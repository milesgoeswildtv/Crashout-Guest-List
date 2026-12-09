// Normalized frame space, relative to the unmirrored source fighter canvas.
export type Transform = [number, number, number, number]; // x, y, rotation in degrees, scale
type Segment = {
  role: string;
  socket: string;
  local: Transform;
  width: number;
  height: number;
  points?: [number, number][];
};
export type Pose = {
  frame: number;
  sockets: Record<string, Transform>;
  pieces: Segment[];
};
export type Appearance = Partial<
  Record<
    "weapon" | "vfx" | "character",
    {
      id: string;
      name: string;
      manifest: {
        images: Record<string, string>;
        outfit?: string;
        tracks?: Record<string, Record<string, Pose[]>>;
      };
    }
  >
>;

export function loadLayers(
  appearance: Appearance | undefined,
  skin: string,
  move: string,
) {
  return [appearance?.weapon, appearance?.vfx].flatMap((item) => {
    const poses = item?.manifest.tracks?.[skin]?.[move];
    if (!item || !poses?.length) return [];
    const images = new Map<string, HTMLImageElement>();
    for (const role of new Set(
      poses.flatMap((pose) => pose.pieces.map((piece) => piece.role)),
    )) {
      const url = item.manifest.images[role];
      if (!url) continue;
      const image = new Image();
      image.src = url;
      images.set(role, image);
    }
    return [{ poses, images }];
  });
}

export function drawLayers(
  ctx: CanvasRenderingContext2D,
  layers: ReturnType<typeof loadLayers>,
  frame: number,
  w: number,
  h: number,
) {
  for (const { poses, images } of layers) {
    const pose = poses.findLast((p) => p.frame <= frame);
    for (const piece of pose?.pieces ?? []) {
      const socket = pose!.sockets[piece.socket],
        image = images.get(piece.role);
      if (!socket || !image?.complete || !image.naturalWidth) continue;
      const [x, y, angle, scale] = socket,
        [dx, dy, rotation, size] = piece.local;
      ctx.save();
      ctx.translate(x * w, y * h);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.scale(scale, scale);
      ctx.translate(dx * w, dy * h);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(size, size);
      if (piece.points) {
        for (let i = 1; i < piece.points.length; i++) {
          const [ax, ay] = piece.points[i - 1],
            [bx, by] = piece.points[i],
            vx = (bx - ax) * w,
            vy = (by - ay) * h;
          ctx.save();
          ctx.translate(ax * w, ay * h);
          ctx.rotate(Math.atan2(vy, vx));
          ctx.drawImage(
            image,
            0,
            (-piece.height * h) / 2,
            Math.hypot(vx, vy),
            piece.height * h,
          );
          ctx.restore();
        }
      } else
        ctx.drawImage(
          image,
          (-piece.width * w) / 2,
          (-piece.height * h) / 2,
          piece.width * w,
          piece.height * h,
        );
      ctx.restore();
    }
  }
}
