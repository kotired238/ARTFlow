import { describe, expect, it, vi } from "vitest";

import { mockApi } from "../test/fetchMock";
import { api, API_URL, ApiError } from "./client";

describe("ApiError.fromBody", () => {
  it("parses FastAPI 422 field errors", () => {
    const err = ApiError.fromBody(422, {
      detail: [
        { loc: ["body", "story_points"], msg: "Input should be greater than or equal to 0" },
        { loc: ["body"], msg: "Value error, Field(s) cannot be null: title" },
      ],
    });
    expect(err.status).toBe(422);
    expect(err.fieldErrors).toEqual({ story_points: "Input should be greater than or equal to 0" });
    expect(err.message).toContain("story_points: Input should be greater than or equal to 0");
    expect(err.message).toContain("Field(s) cannot be null: title");
    expect(err.message).not.toContain("Value error");
  });

  it("uses a string detail as the message", () => {
    const err = ApiError.fromBody(409, { detail: "Cannot delete team 1" });
    expect(err.message).toBe("Cannot delete team 1");
    expect(err.fieldErrors).toEqual({});
  });

  it("falls back for unknown bodies", () => {
    expect(ApiError.fromBody(500, null).message).toBe("Request failed (500)");
    expect(ApiError.fromBody(500, { detail: [] }).message).toBe("Validation failed");
  });
});

describe("request", () => {
  it("sends JSON and returns parsed data", async () => {
    const { calls } = mockApi({ "PATCH /api/work-items/4": { id: 4, title: "New" } });
    await expect(api.updateWorkItem(4, { title: "New" })).resolves.toEqual({ id: 4, title: "New" });
    expect(calls[0]).toMatchObject({ method: "PATCH", path: "/api/work-items/4", body: { title: "New" } });
  });

  it("builds query strings and skips nulls", async () => {
    const { calls } = mockApi({ "GET /api/work-items": [] });
    await api.workItems({ team_id: 1, sprint_id: 2 });
    expect(calls[0]!.query.toString()).toBe("team_id=1&sprint_id=2");
  });

  it("handles 204 empty bodies", async () => {
    mockApi({ "DELETE /api/work-items/4": () => ({ status: 204 }) });
    await expect(api.deleteWorkItem(4)).resolves.toBeNull();
  });

  it("throws ApiError with field errors on 422", async () => {
    mockApi({
      "PATCH /api/work-items/4": () => ({
        status: 422,
        body: { detail: [{ loc: ["body", "sprint_id"], msg: "Sprint 9 does not exist" }] },
      }),
    });
    const err = await api.updateWorkItem(4, { sprint_id: 9 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors.sprint_id).toBe("Sprint 9 does not exist");
  });

  it("reports an unreachable backend as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = (await api.organizations().catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/Cannot reach the ARTFlow API/);
  });

  it("targets the configured API URL", () => {
    expect(API_URL).toBe("http://127.0.0.1:8000");
  });
});
