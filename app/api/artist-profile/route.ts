import { NextRequest, NextResponse } from 'next/server';
import { artistProfile } from '@/lib/server/artistProfile';

/** Similar artists and subgenres for one artist, used by Taste Drop matching. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const artist = request.nextUrl.searchParams.get('artist')?.trim() || '';
  if (!artist || artist.length > 200) return NextResponse.json({ error: 'Name one artist (1–200 characters).' }, { status: 400 });
  const profile = await artistProfile(artist);
  return NextResponse.json(profile, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
