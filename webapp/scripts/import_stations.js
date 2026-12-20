const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');
const Database = require('better-sqlite3');

const csvFilePath = path.join(__dirname, '../../consolidation-etalab-schema-irve-statique-v-2.3.1-20260709.csv');
const dbPath = path.join(__dirname, '../data/monpleinelec.db');

// Ensure data dir exists
if (!fs.existsSync(path.dirname(dbPath))) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

// Remove old DB if exists
if (fs.existsSync(dbPath)) {
  fs.unlinkSync(dbPath);
}

const db = new Database(dbPath);

// Create table
db.exec(`
  CREATE TABLE charging_stations (
    id TEXT PRIMARY KEY,
    name TEXT,
    operator TEXT,
    address TEXT,
    power_kw REAL,
    latitude REAL,
    longitude REAL
  );
  
  CREATE INDEX idx_lat_lon ON charging_stations(latitude, longitude);
`);

const insertStmt = db.prepare(`
  INSERT INTO charging_stations (id, name, operator, address, power_kw, latitude, longitude)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

let count = 0;
let totalProcessed = 0;

console.log('Starting import...');

const parser = parse({
  columns: true,
  delimiter: ',',
  skip_empty_lines: true
});

parser.on('readable', function() {
  let record;
  while ((record = parser.read()) !== null) {
    totalProcessed++;
    const power = parseFloat(record.puissance_nominale) || 0;
    const isCCS = record.prise_type_combo_ccs && record.prise_type_combo_ccs.toLowerCase() === 'true';
    
    if (power >= 100 && isCCS) {
      const lat = parseFloat(record.consolidated_latitude);
      const lon = parseFloat(record.consolidated_longitude);
      
      // Avoid inserting duplicate stations if id_station_itinerance is the same (we group by station, not charge point)
      // Wait, we need to handle duplicates in the DB if we use id_station_itinerance as PK. 
      // Use INSERT OR IGNORE, or keep the highest power.
      try {
        insertStmt.run(
          record.id_station_itinerance || Math.random().toString(),
          record.nom_station,
          record.nom_operateur,
          record.adresse_station,
          power,
          lat,
          lon
        );
        count++;
      } catch (e) {
        if (e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
          // If station already exists, maybe update if power is higher
          const existing = db.prepare('SELECT power_kw FROM charging_stations WHERE id = ?').get(record.id_station_itinerance);
          if (existing && power > existing.power_kw) {
             db.prepare('UPDATE charging_stations SET power_kw = ? WHERE id = ?').run(power, record.id_station_itinerance);
          }
        } else {
          console.error(e);
        }
      }
    }
  }
});

parser.on('error', function(err) {
  console.error(err.message);
});

parser.on('end', function() {
  console.log(`Finished import. Processed ${totalProcessed} rows. Inserted ${count} stations >= 100kW with CCS.`);
  db.close();
});

// Create read stream
fs.createReadStream(csvFilePath).pipe(parser);
