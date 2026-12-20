import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET() {
  try {
    const dataPath = path.join(process.cwd(), 'src/data/tarif_operateurs.json');
    const fileContents = fs.readFileSync(dataPath, 'utf8');
    const operators = JSON.parse(fileContents);
    
    // We just need ID and name
    const simplifiedOperators = operators.map((op: any) => ({
      id: op.operator_id,
      name: op.operator_name
    }));

    return NextResponse.json(simplifiedOperators);
  } catch (error) {
    console.error('Error reading operators data:', error);
    return NextResponse.json({ error: 'Failed to load operators data' }, { status: 500 });
  }
}
