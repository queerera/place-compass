import { PMTiles, type RangeResponse, type Source } from "pmtiles";

/**
 * The background map is one PMTiles file, stored in pieces because our storage
 * limits the size of a file. The map only asks for the bytes it needs.
 */
const PIECE = 40_000_000;
const FOLDER = process.env.NEXT_PUBLIC_MAP_FOLDER ?? "https://oznmqvhbyoneewfhnfnu.supabase.co/storage/v1/object/public/map/new-england-42821472";

class Pieces implements Source {
  getKey = () => "new-england";

  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    const parts: Promise<ArrayBuffer>[] = [];
    for (let at = offset; at < offset + length;) {
      const piece = Math.floor(at / PIECE);
      const end = Math.min(offset + length, (piece + 1) * PIECE);
      parts.push(this.read(piece, at - piece * PIECE, end - piece * PIECE - 1, signal));
      at = end;
    }
    const loaded = await Promise.all(parts);
    return { data: loaded.length === 1 ? loaded[0] : await new Blob(loaded).arrayBuffer() };
  }

  private async read(piece: number, first: number, last: number, signal?: AbortSignal) {
    const answer = await fetch(`${FOLDER}/${piece}`, { signal, referrerPolicy: "no-referrer", headers: { Range: `bytes=${first}-${last}` } });
    if (answer.status !== 206) throw new Error(`Map: ${answer.status}`);
    return answer.arrayBuffer();
  }
}

export const mapFile = new PMTiles(new Pieces());
