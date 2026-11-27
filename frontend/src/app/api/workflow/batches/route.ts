import type { NextRequest } from 'next/server';
import { createWorkflowBatch, getWorkflowBatches } from '@/lib/workflow-server';

export async function GET(request: NextRequest) { return getWorkflowBatches(request); }
export async function POST(request: NextRequest) { return createWorkflowBatch(request); }
