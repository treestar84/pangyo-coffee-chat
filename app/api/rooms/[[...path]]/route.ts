import { env } from 'cloudflare:workers';
import { handleRoomsRequest } from '../../../../lib/rooms/handler.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return handleRoomsRequest(request, env.DB); }
export async function POST(request: Request) { return handleRoomsRequest(request, env.DB); }
export async function DELETE(request: Request) { return handleRoomsRequest(request, env.DB); }
export async function PUT(request: Request) { return handleRoomsRequest(request, env.DB); }
export async function PATCH(request: Request) { return handleRoomsRequest(request, env.DB); }
export async function OPTIONS(request: Request) { return handleRoomsRequest(request, env.DB); }
