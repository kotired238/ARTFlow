import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Epic } from "../api/types";
import { mockApi, type MockRequest } from "../test/fetchMock";
import { epics, features, item } from "../test/fixtures";
import { renderWithProviders } from "../test/render";
import { HierarchyTree } from "./HierarchyTree";

const orgFeatures = features.filter((f) => f.epic_id !== 99);

function setup(epicList: Epic[] = epics) {
  const api = mockApi({
    "GET /api/work-items": (req: MockRequest) => {
      if (req.query.get("no_feature") === "true") {
        return { body: [item({ id: 30, title: "Orphan bug", type: "Bug", status: "Done", story_points: 2, feature_id: null }), item({ id: 31, title: "Orphan story", story_points: 3 })] };
      }
      if (req.query.get("feature_id") === "5") {
        return { body: [item({ id: 10, title: "Invoice table", status: "Done", story_points: 8, feature_id: 5 }), item({ id: 11, title: "Invoice PDF", story_points: 5, feature_id: 5 })] };
      }
      return { body: [] };
    },
  });
  const onOpen = vi.fn();
  const view = renderWithProviders(<HierarchyTree orgId={1} epics={epicList} features={orgFeatures} onOpen={onOpen} />);
  return { ...api, onOpen, view, user: userEvent.setup() };
}

const node = (name: string) => screen.getByRole("treeitem", { name });
const row = (name: string) => node(name).querySelector<HTMLElement>("[data-tree-row]")!;
const featureCalls = (calls: MockRequest[], id: string) => calls.filter((c) => c.query.get("feature_id") === id).length;

describe("HierarchyTree", () => {
  it("shows epic rollups from the server's progress, plus an org-wide total", () => {
    setup();
    const portal = row("Customer Portal");
    expect(within(portal).getByTestId("rollup-points")).toHaveTextContent("8 / 21 pts");
    expect(within(portal).getByTestId("rollup-percent")).toHaveTextContent("38.1%");
    expect(within(portal).getByTestId("rollup-items")).toHaveTextContent("2 / 6 done");
    expect(within(portal).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "38.1");
    expect(within(row("Platform Observability")).getByTestId("rollup-items")).toHaveTextContent("No items");
    // Total recomputed from sums: 8 / 21 pts -> 38.1%.
    expect(screen.getByText(/Org-wide · 8 \/ 21 pts · 38.1%/)).toBeInTheDocument();
  });

  it("expands an epic to show its features with their own rollups", async () => {
    const { user } = setup();
    expect(node("Customer Portal")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("treeitem", { name: "Billing History" })).not.toBeInTheDocument();
    await user.click(row("Customer Portal"));
    expect(node("Customer Portal")).toHaveAttribute("aria-expanded", "true");
    expect(within(row("Billing History")).getByTestId("rollup-percent")).toHaveTextContent("61.5%");
    expect(within(row("Billing History")).getByTestId("rollup-points")).toHaveTextContent("8 / 13 pts");
    expect(within(row("Support Center")).getByTestId("rollup-percent")).toHaveTextContent("0%");
    expect(screen.queryByText("Other org feature")).not.toBeInTheDocument();
  });

  it("lazy-loads a feature's items once, on first expand", async () => {
    const { user, calls } = setup();
    await user.click(row("Customer Portal"));
    expect(featureCalls(calls, "5")).toBe(0);
    await user.click(row("Billing History"));
    expect(await screen.findByText("Invoice table")).toBeInTheDocument();
    expect(screen.getByText("Invoice PDF")).toBeInTheDocument();
    await user.click(row("Billing History")); // collapse
    await user.click(row("Billing History")); // expand again: served from cache
    expect(await screen.findByText("Invoice table")).toBeInTheDocument();
    expect(featureCalls(calls, "5")).toBe(1);
  });

  it("shows empty states for an epic without features and a feature without items", async () => {
    const { user } = setup();
    await user.click(row("Platform Observability"));
    expect(screen.getByText("No features yet")).toBeInTheDocument();
    await user.click(row("Customer Portal"));
    await user.click(row("Support Center"));
    expect(await within(node("Support Center")).findByText("No items")).toBeInTheDocument();
  });

  it("rolls up items without a feature client-side", async () => {
    const { user } = setup();
    await waitFor(() => expect(within(row("No feature")).getByTestId("rollup-points")).toHaveTextContent("2 / 5 pts"));
    expect(within(row("No feature")).getByTestId("rollup-percent")).toHaveTextContent("40%");
    await user.click(row("No feature"));
    expect(screen.getByText("Orphan story")).toBeInTheDocument();
  });

  it("opens an item from the tree", async () => {
    const { user, onOpen } = setup();
    await user.click(row("Customer Portal"));
    await user.click(row("Billing History"));
    await user.click(await screen.findByRole("button", { name: /Invoice PDF/ }));
    expect(onOpen).toHaveBeenCalledWith(11);
  });

  it("supports keyboard expand, collapse and row navigation", async () => {
    const { user } = setup();
    row("Customer Portal").focus();
    await user.keyboard("{ArrowRight}");
    expect(node("Customer Portal")).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{ArrowDown}");
    expect(row("Billing History")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(node("Billing History")).toHaveAttribute("aria-expanded", "true");
    row("Customer Portal").focus();
    await user.keyboard("{ArrowLeft}");
    expect(node("Customer Portal")).toHaveAttribute("aria-expanded", "false");
  });


  it("reports a failed epics/features load instead of claiming there are no epics", async () => {
    mockApi({ "GET /api/work-items": [] });
    const onRetry = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <HierarchyTree orgId={1} epics={[]} features={[]} onOpen={() => undefined} error={new Error("Cannot reach the ARTFlow API. Is the backend running?")} onRetry={onRetry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load epics and features: Cannot reach the ARTFlow API");
    expect(screen.queryByText("No epics in this organization yet")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows loading rather than an empty state while epics load", () => {
    mockApi({ "GET /api/work-items": [] });
    renderWithProviders(<HierarchyTree orgId={1} epics={[]} features={[]} onOpen={() => undefined} isLoading />);
    expect(screen.queryByText("No epics in this organization yet")).not.toBeInTheDocument();
    expect(within(screen.getByRole("tree")).getByText("Loading…")).toBeInTheDocument();
  });
});
