import { describe, test, expect } from "vitest";
import {
  sigmoid,
  logitsToRgbaMask,
  extractOutputTensor,
} from "../src/utils/background-remover/processor";

describe("Background Remover Processor", () => {
  test("sigmoid maps logits into (0, 1)", () => {
    expect(sigmoid(0)).toBeCloseTo(0.5, 5);
    expect(sigmoid(10)).toBeGreaterThan(0.9999);
    expect(sigmoid(-10)).toBeLessThan(0.0001);
  });

  test("logitsToRgbaMask converts logits to RGBA alpha mask", () => {
    const logits = new Float32Array([-20, 0, 20, 0]);
    const rgba = logitsToRgbaMask(logits, 2, 2);

    expect(rgba.length).toBe(16);
    expect(rgba[3]).toBe(0);
    expect(rgba[7]).toBe(128);
    expect(rgba[11]).toBe(255);
    expect(rgba[0]).toBe(255);
    expect(rgba[1]).toBe(255);
    expect(rgba[2]).toBe(255);
  });

  test("extractOutputTensor resolves logits or fallback tensor keys", () => {
    const mockTensor = { dims: [1, 1, 2, 2], data: new Float32Array(4) };
    expect(extractOutputTensor({ logits: mockTensor })).toBe(mockTensor);
    expect(extractOutputTensor({ output_image: mockTensor })).toBe(mockTensor);
    expect(extractOutputTensor({ custom_out: mockTensor })).toBe(mockTensor);
    expect(() => extractOutputTensor({})).toThrow("Unexpected model output keys: none");
  });
});
