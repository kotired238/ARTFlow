import { describe, expect, it } from "vitest";

import { DEFAULT_BACKLOG_FILTERS, readSelection, selectionParams } from "./selection";

describe("readSelection", () => {
  it("reads view, board context, item and backlog filters", () => {
    expect(readSelection("?view=backlog&team=2&sprint=3&item=7&bteam=1&bsprint=all&bstatus=Ready&q=pdf")).toEqual({
      view: "backlog",
      team: 2,
      sprint: 3,
      item: 7,
      backlog: { team: 1, sprint: "all", status: "Ready", q: "pdf" },
    });
  });

  it("ignores malformed, negative, fractional and unsafe ids and unknown statuses", () => {
    const s = readSelection("?view=nope&team=-1&sprint=1.5&item=99999999999999999999&bsprint=x&bstatus=Doing");
    expect(s).toEqual({ view: "board", team: null, sprint: null, item: null, backlog: DEFAULT_BACKLOG_FILTERS });
  });

  it("round-trips through selectionParams, omitting defaults", () => {
    const selection = readSelection("?view=backlog&bsprint=3&q=%20login%20");
    const params = selectionParams(selection);
    expect(params.toString()).toBe("view=backlog&bsprint=3&q=login");
    expect(selectionParams(readSelection("")).toString()).toBe("");
  });
});
