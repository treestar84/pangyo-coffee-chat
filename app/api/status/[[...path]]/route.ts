import { env } from 'cloudflare:workers';
import { handleStatusRequest } from '../../../../lib/status/handler.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return handleStatusRequest(request, env.DB); }
export async function POST(request: Request) { return handleStatusRequest(request, env.DB); }
export async function DELETE(request: Request) { return handleStatusRequest(request, env.DB); }
