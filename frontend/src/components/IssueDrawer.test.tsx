import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { WorkItem, WorkItemPatch } from "../api/types";
import { deferred, mockApi, type MockRequest, type MockResponse } from "../test/fetchMock";
import { epics, features, item, sprints, teams } from "../test/fixtures";
import { renderWithProviders } from "../test/render";
import { IssueDrawer, parseField, type DrawerTarget } from "./IssueDrawer";

function setup(target: DrawerTarget = { mode: "edit", id: 7 }, overrides: Record<string, unknown> = {}) {
  let current: WorkItem = item({ id: 7, title: "Invoice table", story_points: 5, assignee: "Leo", feature_id: 5, sprint_id: 2 });
  const api = mockApi({
    "GET /api/work-items/7": () => ({ body: current }),
    "PATCH /api/work-items/7": (req: MockRequest) => {
      current = { ...current, ...(req.body as WorkItemPatch) };
      return { body: current };
    },
    "DELETE /api/work-items/7": () => ({ status: 204 }),
    "GET /api/teams/1/sprints/2/load": {},
    ...overrides,
  });
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const view = renderWithProviders(
    <IssueDrawer
      target={target}
      teams={teams}
      sprints={sprints}
      epics={epics}
      features={features.filter((f) => f.epic_id === 1)}
      onClose={onClose}
      onCreated={onCreated}
    />,
  );
  return { ...api, onClose, onCreated, user: userEvent.setup(), unmountDrawer: view.unmount };
}

const patches = (writes: MockRequest[]) => writes.filter((w) => w.method === "PATCH").map((w) => w.body);

describe("IssueDrawer (edit)", () => {
  it("loads the item into the form", async () => {
    setup();
    expect(await screen.findByLabelText("Title")).toHaveValue("Invoice table");
    expect(screen.getByLabelText("Story points")).toHaveValue(5);
    expect(screen.getByLabelText("Assignee")).toHaveValue("Leo");
    expect(screen.getByLabelText("Feature")).toHaveValue("5");
    expect(screen.getByLabelText("Sprint")).toHaveValue("2");
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Work item #7");
  });

  it("saves the title on blur with a one-field PATCH", async () => {
    const { user, writes } = setup();
    const title = await screen.findByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Invoice history table");
    await user.tab();
    await waitFor(() => expect(patches(writes())).toEqual([{ title: "Invoice history table" }]));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("does not save when the value is unchanged", async () => {
    const { user, writes } = setup();
    const title = await screen.findByLabelText("Title");
    await user.click(title);
    await user.tab();
    await user.click(screen.getByLabelText("Assignee"));
    await user.tab();
    expect(writes()).toEqual([]);
  });

  it("blocks a blank title client-side", async () => {
    const { user, writes } = setup();
    const title = await screen.findByLabelText("Title");
    await user.clear(title);
    await user.tab();
    expect(await screen.findByText("Title is required")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it.each([
    ["-3", "Story points cannot be negative"],
    ["101", "Story points cannot exceed 100"],
    ["2.5", "Story points must be a whole number"],
  ])("rejects story points %s without a request", async (value, message) => {
    const { user, writes } = setup();
    const points = await screen.findByLabelText("Story points");
    await user.clear(points);
    await user.type(points, value);
    await user.tab();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("saves cleared points and assignee as null", async () => {
    const { user, writes } = setup();
    await user.clear(await screen.findByLabelText("Story points"));
    await user.tab();
    await user.clear(screen.getByLabelText("Assignee"));
    await user.tab();
    await waitFor(() => expect(patches(writes())).toEqual([{ story_points: null }, { assignee: null }]));
  });

  it("saves selects immediately, including null sprint and feature", async () => {
    const { user, writes } = setup();
    await user.selectOptions(await screen.findByLabelText("Status"), "Review");
    await user.selectOptions(screen.getByLabelText("Type"), "Bug");
    await user.selectOptions(screen.getByLabelText("Sprint"), "");
    await user.selectOptions(screen.getByLabelText("Feature"), "");
    await user.selectOptions(screen.getByLabelText("Team"), "2");
    await waitFor(() =>
      expect(patches(writes())).toEqual([
        { status: "Review" },
        { type: "Bug" },
        { sprint_id: null },
        { feature_id: null },
        { team_id: 2 },
      ]),
    );
  });

  it("settles every field when several saves overlap", async () => {
    // Status responds slowly with an error; type responds immediately. Both must settle.
    const slow = deferred<MockResponse>();
    const { user } = setup(undefined, {
      "PATCH /api/work-items/7": (req: MockRequest) =>
        "status" in (req.body as object)
          ? slow.promise
          : { body: item({ id: 7, title: "Invoice table", type: "Bug", sprint_id: 2, feature_id: 5 }) },
    });
    const status = await screen.findByLabelText("Status");
    await user.selectOptions(status, "Review");
    await user.selectOptions(screen.getByLabelText("Type"), "Bug");
    await screen.findByText("Saved");
    slow.resolve({ status: 422, body: { detail: [{ loc: ["body", "status"], msg: "Status rejected" }] } });
    expect(await screen.findByText("Status rejected")).toBeInTheDocument();
    await waitFor(() => expect(status).toHaveValue("Backlog"));
    expect(screen.queryByText("Saving…")).not.toBeInTheDocument();
  });

  it("shows the server's field error and reverts the field", async () => {
    const { user } = setup(undefined, {
      "PATCH /api/work-items/7": () => ({
        status: 422,
        body: { detail: [{ loc: ["body", "sprint_id"], msg: "Sprint 3 belongs to a different organization" }] },
      }),
    });
    const sprint = await screen.findByLabelText("Sprint");
    await user.selectOptions(sprint, "3");
    expect(await screen.findByText("Sprint 3 belongs to a different organization")).toBeInTheDocument();
    expect(sprint).toHaveValue("2");
  });

  it("requires confirmation before deleting", async () => {
    const { user, writes, onClose } = setup();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(screen.getByText(/This cannot be undone/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(writes()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes().map((w) => `${w.method} ${w.path}`)).toEqual(["DELETE /api/work-items/7"]);
  });

  it("returns focus to the element that opened it", async () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const view = setup();
    expect(await screen.findByLabelText("Title")).toHaveFocus();
    view.unmountDrawer();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("closes on Escape and on the close button", async () => {
    const { user, onClose } = setup();
    await screen.findByLabelText("Title");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("reports an item that no longer exists", async () => {
    setup(undefined, { "GET /api/work-items/7": () => ({ status: 404, body: { detail: "WorkItem 7 not found" } }) });
    expect(await screen.findByText("This work item no longer exists.")).toBeInTheDocument();
  });
});

describe("IssueDrawer (create)", () => {
  it("creates an item in the current team and sprint", async () => {
    const created = item({ id: 50, title: "New story" });
    const { user, writes, onCreated } = setup(
      { mode: "create", teamId: 1, sprintId: 2 },
      { "POST /api/work-items": () => ({ status: 201, body: created }) },
    );
    await user.type(screen.getByLabelText("Title"), "  New story ");
    await user.type(screen.getByLabelText("Story points"), "3");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(50));
    expect(writes()[0]!.body).toEqual({
      title: "New story",
      description: "",
      type: "Story",
      story_points: 3,
      status: "Backlog",
      assignee: null,
      team_id: 1,
      sprint_id: 2,
      feature_id: null,
    });
  });

  it("validates before sending and shows server errors", async () => {
    const { user, writes } = setup(
      { mode: "create", teamId: 1, sprintId: null },
      {
        "POST /api/work-items": () => ({
          status: 422,
          body: { detail: [{ loc: ["body", "team_id"], msg: "Team 1 does not exist" }] },
        }),
      },
    );
    expect(screen.getByLabelText("Sprint")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Title is required")).toBeInTheDocument();
    expect(writes()).toEqual([]);

    await user.type(screen.getByLabelText("Title"), "Story");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Team 1 does not exist")).toBeInTheDocument();
  });
});

describe("parseField", () => {
  it("converts and validates values", () => {
    expect(parseField("title", "  x  ")).toEqual({ ok: true, value: "x" });
    expect(parseField("story_points", "")).toEqual({ ok: true, value: null });
    expect(parseField("story_points", "0")).toEqual({ ok: true, value: 0 });
    expect(parseField("story_points", "abc").ok).toBe(false);
    expect(parseField("assignee", "   ")).toEqual({ ok: true, value: null });
    expect(parseField("sprint_id", "")).toEqual({ ok: true, value: null });
    expect(parseField("feature_id", "5")).toEqual({ ok: true, value: 5 });
    expect(parseField("title", "x".repeat(201)).ok).toBe(false);
  });
});
