import { env } from 'cloudflare:workers';
import { handlePlansRequest } from '../../../../lib/plans/handler.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return handlePlansRequest(request, env.DB); }
export async function POST(request: Request) { return handlePlansRequest(request, env.DB); }
export async function DELETE(request: Request) { return handlePlansRequest(request, env.DB); }
