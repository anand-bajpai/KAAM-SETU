import test from "node:test";
import assert from "node:assert/strict";
import { checkWorkMedia, isVideoFile, WORK_MAX_PHOTOS } from "../workMedia.js";

const photo = (size = 1000) => ({ type: "image/jpeg", size });
const video = (size = 1000) => ({ type: "video/mp4", size });

test("nothing chosen is an error", () => {
  assert.match(checkWorkMedia([]), /at least one/);
});

test("photos up to the limit are fine; more than the limit is not", () => {
  assert.equal(checkWorkMedia(Array.from({ length: WORK_MAX_PHOTOS }, () => photo())), null);
  assert.match(checkWorkMedia(Array.from({ length: WORK_MAX_PHOTOS + 1 }, () => photo())), /up to 5/);
});

test("a video cannot be mixed with photos", () => {
  assert.match(checkWorkMedia([video(), photo()]), /one video/);
  assert.equal(checkWorkMedia([video()], { videoSeconds: 30 }), null);
});

test("a video longer than 60 seconds is refused", () => {
  assert.match(checkWorkMedia([video()], { videoSeconds: 61 }), /60 seconds/);
  assert.equal(checkWorkMedia([video()], { videoSeconds: 60 }), null);
});

test("file size limits: photos 8MB, videos 40MB", () => {
  assert.match(checkWorkMedia([photo(9 * 1024 * 1024)]), /8MB/);
  assert.match(checkWorkMedia([video(41 * 1024 * 1024)]), /40MB/);
});

test("isVideoFile reads the MIME type", () => {
  assert.equal(isVideoFile({ type: "video/webm" }), true);
  assert.equal(isVideoFile({ type: "image/png" }), false);
});
