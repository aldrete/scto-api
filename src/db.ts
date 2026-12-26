import mysql from 'mysql2/promise';

export const pool = mysql.createPool(process.env.DATABASE_URL ?? 'mysql://scto:scto_dev_pass@localhost:3307/scto');

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
}

export async function queryOne<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
  const rows = await query<T>(sql, params);
  return rows[0];
}
