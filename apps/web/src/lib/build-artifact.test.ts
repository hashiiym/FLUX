// @vitest-environment node
import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { createHash } from "node:crypto";
import { fingerprint, packageBuild, verifySegments } from "./build-artifact";

function fixture() {
  return [4096,32768,57344,65536].map((address,i) => ({
    address, addressHex: address.toString(16), name: i+".bin", bytes: 1,
    sha256: createHash("sha256").update("a").digest("hex"), dataBase64: "YQ=="
  }));
}

describe("ESP32 builds", () => {
  it("binds the build to the board, file order, names and source", async () => {
    const a = {name:"a.ino",content:"1"}, b = {name:"b.ino",content:"2"};
    const key = await fingerprint("esp32",[a,b]);
    for (const files of [[b,a],[a,{...b,name:"x.ino"}],[a,{...b,content:"3"}]]) {
      expect(await fingerprint("esp32",files)).not.toBe(key);
    }
    expect(await fingerprint("other",[a,b])).not.toBe(key);
    expect(await fingerprint("esp32",[a,b])).toBe(key);
  });
  it("rejects corrupt, incomplete or overlapping flash data", async () => {
    const segments = fixture();
    await expect(verifySegments(segments.slice(1))).rejects.toThrow();
    segments[1]!.dataBase64 = "Yg==";
    await expect(verifySegments(segments)).rejects.toThrow(/checksum/);
    segments[0]!.bytes = 32768;
    await expect(verifySegments(segments)).rejects.toThrow(/layout/);
  });
  it("exports all four verified segments and the manifest", async () => {
    const zip = unzipSync(await packageBuild("esp32", {segments:fixture(), fingerprint:"x", snapshotId:"test", totalBinaryBytes:4, wallMs:1, activeCpuMs:1}));
    expect(Object.keys(zip)).toHaveLength(5);
    const manifest = JSON.parse(strFromU8(zip["manifest.json"]!));
    for (const [i,segment] of fixture().entries()) {
      expect(strFromU8(zip[segment.name]!)).toBe("a");
      expect(manifest.files[i]).toMatchObject({offset:segment.address,sha256:segment.sha256});
    }
  });
});

it("creates an erased 4 MB simulation image with each segment at its flash offset", async () => {
  const { simulationImage } = await import("./build-artifact");
  const image = await simulationImage(fixture());
  expect(image.length).toBe(4194304);
  for (const s of fixture()) expect(image[s.address]).toBe(97);
  expect(image[0x9000]).toBe(0xff);
  expect(image[0]).toBe(0xff);
});
