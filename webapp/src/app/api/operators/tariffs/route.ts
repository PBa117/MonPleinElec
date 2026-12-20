import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DATA_PATH = path.join(process.cwd(), 'src/data/tarif_operateurs.json');

export async function GET() {
  try {
    const fileContents = fs.readFileSync(DATA_PATH, 'utf8');
    const operators = JSON.parse(fileContents);
    return NextResponse.json(operators, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Error reading operator tariffs:', error);
    return NextResponse.json(
      { error: 'Impossible de charger les tarifs des opérateurs.' },
      { status: 500 }
    );
  }
}
