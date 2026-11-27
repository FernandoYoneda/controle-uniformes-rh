import type { NextRequest } from 'next/server';
import { serveExcelReport } from '@/lib/report-server';

export async function GET(request: NextRequest) {
  return serveExcelReport(request, 'deliveries');
}
