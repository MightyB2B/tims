import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata } from "sharp";
import { eq, inArray } from "drizzle-orm";
import { dataDir, db } from "@/db";
import { item, location, photo, tool } from "@/db/schema";

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const ACCEPTED = new Set(["jpeg", "png", "webp", "gif", "heif", "avif", "tiff"]);
export const PHOTO_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const photoDir = path.join(/*turbopackIgnore: true*/ dataDir, "photos");

export class PhotoError extends Error {}

/** Who a photo belongs to. Locations have their own one-photo rule; see saveLocationPhoto. */
export type PhotoOwner = { itemId: number } | { toolId: number } | { ticketId: number } | { expenseId: number };

/**
 * Validate an upload from its actual bytes (not its name or declared type), then re-encode it.
 * Re-encoding drops everything but pixels: EXIF, GPS location, embedded scripts or polyglot payloads.
 */
async function storePhoto(file: File, owner: PhotoOwner | { locationId: number }, userId: string) {
  if (!(file instanceof File) || file.size === 0) throw new PhotoError("Choose a photo to upload.");
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoError("Photos must be 15 MB or smaller.");
  const input = Buffer.from(await file.arrayBuffer());

  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).metadata();
  } catch {
    throw new PhotoError("That file isn't a photo TIMS can read. Use JPEG, PNG, WebP or HEIC.");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new PhotoError("That file isn't a photo TIMS can read. Use JPEG, PNG, WebP or HEIC.");

  const id = randomUUID();
  const base = sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).rotate(); // apply EXIF orientation, then forget it
  const full = await base.clone().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const thumb = await base.clone().resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();

  await fs.writeFile(path.join(/*turbopackIgnore: true*/ photoDir, `${id}.webp`), full.data, { mode: 0o600 });
  await fs.writeFile(path.join(/*turbopackIgnore: true*/ photoDir, `${id}_t.webp`), thumb, { mode: 0o600 });

  await db.insert(photo).values({ id, ...owner, width: full.info.width, height: full.info.height, bytes: full.data.length, createdBy: userId });
  return id;
}

/** Saves a photo for an item (pass its id), a tool, a repair ticket or an expense. The first item or tool photo becomes its cover. */
export async function savePhoto(file: File, owner: number | PhotoOwner, userId: string) {
  const o: PhotoOwner = typeof owner === "number" ? { itemId: owner } : owner;
  const id = await storePhoto(file, o, userId);
  if ("itemId" in o) {
    const row = await db.query.item.findFirst({ where: eq(item.id, o.itemId), columns: { coverPhotoId: true } });
    if (row && !row.coverPhotoId) await db.update(item).set({ coverPhotoId: id }).where(eq(item.id, o.itemId));
  } else if ("toolId" in o) {
    const row = await db.query.tool.findFirst({ where: eq(tool.id, o.toolId), columns: { coverPhotoId: true } });
    if (row && !row.coverPhotoId) await db.update(tool).set({ coverPhotoId: id }).where(eq(tool.id, o.toolId));
  }
  return id;
}

/** A location has one photo, of the place or the outside of the box. A new one replaces the old. */
export async function saveLocationPhoto(file: File, locationId: number, userId: string) {
  const id = await storePhoto(file, { locationId }, userId);
  await db.update(location).set({ photoId: id }).where(eq(location.id, locationId));
  await removeLocationPhotos(locationId, id);
  return id;
}

/** Delete a location's photos, keeping `keep` if given. Clears the location's photo when that one goes. */
export async function removeLocationPhotos(locationId: number, keep?: string) {
  const old = await db.select({ id: photo.id }).from(photo).where(eq(photo.locationId, locationId));
  const gone = old.filter((p) => p.id !== keep);
  if (!gone.length) return;
  await db.delete(photo).where(inArray(photo.id, gone.map((p) => p.id)));
  if (!keep) await db.update(location).set({ photoId: null }).where(eq(location.id, locationId));
  await Promise.all(gone.map((p) => deletePhotoFiles(p.id)));
}

export async function readPhoto(id: string, size: "full" | "thumb") {
  if (!PHOTO_ID_RE.test(id)) return null;
  try {
    return await fs.readFile(path.join(/*turbopackIgnore: true*/ photoDir, size === "thumb" ? `${id}_t.webp` : `${id}.webp`));
  } catch {
    return null;
  }
}

export async function deletePhotoFiles(id: string) {
  if (!PHOTO_ID_RE.test(id)) return;
  await Promise.allSettled([fs.unlink(path.join(/*turbopackIgnore: true*/ photoDir, `${id}.webp`)), fs.unlink(path.join(/*turbopackIgnore: true*/ photoDir, `${id}_t.webp`))]);
}
