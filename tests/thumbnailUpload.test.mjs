import assert from "node:assert/strict";
import test from "node:test";

import { checkThumbnailPayload } from "../app/lib/training/thumbnailUpload.ts";

const ID = "0f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const jpeg = (size = 2000, head = [0xff, 0xd8, 0xff]) => {
  const bytes = Buffer.alloc(size, 7);
  Buffer.from(head).copy(bytes);
  return bytes.toString("base64");
};

test("accetta un JPEG valido, anche con prefisso data URL", () => {
  for (const image of [jpeg(), `data:image/jpeg;base64,${jpeg()}`]) {
    const result = checkThumbnailPayload({ exercise_id: ID.toUpperCase(), image });
    assert.equal(result.ok, true);
    assert.equal(result.id, ID);
    assert.equal(result.bytes.length, 2000);
  }
});

test("rifiuta id non validi, immagini che non sono JPEG, troppo piccole o troppo grandi", () => {
  const cases = [
    [{ exercise_id: "../../etc", image: jpeg() }, /Esercizio/],
    [{ exercise_id: ID, image: jpeg(2000, [0x89, 0x50, 0x4e]) }, /JPEG/],
    [{ exercise_id: ID, image: jpeg(100) }, /Dimensione/],
    [{ exercise_id: ID, image: jpeg(200 * 1024) }, /grande|Dimensione/],
    [{ exercise_id: ID, image: "non base64 !!" }, /non valida/],
    [{ exercise_id: ID }, /non valida/],
    [null, /Richiesta/],
  ];
  for (const [body, pattern] of cases) {
    const result = checkThumbnailPayload(body);
    assert.equal(result.ok, false, JSON.stringify(body).slice(0, 60));
    assert.match(result.error, pattern);
  }
});
