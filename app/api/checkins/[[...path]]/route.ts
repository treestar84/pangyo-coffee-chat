import { env } from 'cloudflare:workers';
import { handleCheckinsRequest } from '../../../../lib/checkins/handler.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return handleCheckinsRequest(request, env.DB); }
export async function POST(request: Request) { return handleCheckinsRequest(request, env.DB); }
export async function DELETE(request: Request) { return handleCheckinsRequest(request, env.DB); }
