import { act, renderHook, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { keys, useMoveWorkItem } from "../api/hooks";
import type { WorkItem } from "../api/types";
import { deferred, mockApi, type MockResponse } from "../test/fetchMock";
import { features, item } from "../test/fixtures";
import { makeWrapper, newQueryClient, renderWithProviders } from "../test/render";
import { Board } from "./Board";

const boardItems: WorkItem[] = [
  item({ id: 1, title: "Social sign-in", type: "Story", story_points: 8, status: "In Progress", assignee: "Maya Chen", feature_id: 5 }),
  item({ id: 2, title: "Duplicate accounts bug", type: "Bug", story_points: 2, status: "Review" }),
  item({ id: 3, title: "Trace context", type: "Enabler", story_points: null, status: "Done" }),
  item({ id: 4, title: "Ticket form", status: "Done", rank_order: 500 }),
];

describe("Board", () => {
  it("renders cards in their columns with badges, points, assignee and feature", async () => {
    const { calls } = mockApi({ "GET /api/work-items": boardItems });
    renderWithProviders(<Board teamId={1} sprintId={2} features={features} onOpen={() => undefined} />);

    const inProgress = await screen.findByRole("region", { name: "In Progress column" });
    const card = within(inProgress).getByTestId("card-1");
    expect(within(card).getByText("Story")).toBeInTheDocument();
    expect(within(card).getByText("8 pts")).toBeInTheDocument();
    expect(within(card).getByText("Maya Chen")).toBeInTheDocument();
    expect(within(card).getByText("Billing History")).toBeInTheDocument();

    expect(within(screen.getByTestId("card-2")).getByText("Bug")).toBeInTheDocument();
    expect(within(screen.getByTestId("card-3")).getByText("Enabler")).toBeInTheDocument();
    expect(within(screen.getByTestId("card-3")).getByTitle("Not estimated")).toBeInTheDocument();

    const done = screen.getByRole("region", { name: "Done column" });
    expect(within(done).getAllByTestId(/^card-/).map((el) => el.dataset.testid)).toEqual(["card-4", "card-3"]);
    expect(screen.getByTestId("count-Done")).toHaveTextContent("2");
    expect(within(screen.getByRole("region", { name: "Backlog column" })).getByText("Drop items here")).toBeInTheDocument();
    expect(calls[0]!.query.toString()).toBe("team_id=1&sprint_id=2");
  });

  it("opens a card on click and on Enter", async () => {
    mockApi({ "GET /api/work-items": boardItems });
    const opened: number[] = [];
    renderWithProviders(<Board teamId={1} sprintId={2} features={features} onOpen={(id) => opened.push(id)} />);
    const card = await screen.findByTestId("card-2");
    card.click();
    card.focus();
    await act(async () => {
      card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(opened).toEqual([2, 2]);
  });

  it("shows an error with retry when items fail to load", async () => {
    mockApi({ "GET /api/work-items": () => ({ status: 500, body: { detail: "boom" } }) });
    renderWithProviders(<Board teamId={1} sprintId={2} features={[]} onOpen={() => undefined} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("useMoveWorkItem", () => {
  function setup(respond: Promise<MockResponse>) {
    const { calls } = mockApi({ "POST /api/work-items/1/move": () => respond, "GET /api/teams/1/sprints/2/load": {} });
    const client = newQueryClient();
    const items = [
      item({ id: 1, status: "Backlog", rank_order: 1000 }),
      item({ id: 2, status: "Done", rank_order: 2000 }),
    ];
    client.setQueryData(keys.board(1, 2), items);
    const { result } = renderHook(() => useMoveWorkItem(1, 2), { wrapper: makeWrapper(client) });
    const board = () => client.getQueryData<WorkItem[]>(keys.board(1, 2))!;
    return { calls, client, result, board, items };
  }

  it("applies the move optimistically, then keeps the server's item", async () => {
    const response = deferred<MockResponse>();
    const { calls, result, board } = setup(response.promise);

    act(() => result.current.mutate({ id: 1, status: "Done", after_id: 2 }));
    await waitFor(() => expect(board().find((i) => i.id === 1)!.status).toBe("Done"));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ status: "Done", after_id: 2 });

    response.resolve({ body: item({ id: 1, status: "Done", rank_order: 3000 }) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(board().find((i) => i.id === 1)!.rank_order).toBe(3000);
  });

  it("rolls back and shows a toast when the server rejects the move", async () => {
    const response = deferred<MockResponse>();
    const { result, board, items } = setup(response.promise);

    act(() => result.current.mutate({ id: 1, status: "Done", after_id: 2 }));
    await waitFor(() => expect(board().find((i) => i.id === 1)!.status).toBe("Done"));

    response.resolve({ status: 500, body: { detail: "Database is locked" } });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(board()).toEqual(items);
    expect(await screen.findByRole("alert")).toHaveTextContent("Move failed: Database is locked");
  });
});
