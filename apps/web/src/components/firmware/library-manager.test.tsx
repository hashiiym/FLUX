import React, {useState} from "react";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
import {render, screen, waitFor, fireEvent} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import {LibraryManager} from "./library-manager";
import type {Header} from "@/lib/cpp-build";

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
it("installs verified headers, restores per account and removes them", async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", async (url:string) => new Response(readFileSync("public" + url)));
  const include = vi.fn();
  function View({account}: {account:string}) {
    const [headers, update] = useState<Header[]>([]);
    return <LibraryManager account={account} headers={headers} update={update} busy={false} include={include}/>;
  }
  const first = render(<View account="one"/>);
  fireEvent.click(screen.getByText(/FLUX Library Manager/));
  await waitFor(() => expect(screen.getAllByText("Install")[0]).toBeEnabled());
  fireEvent.click(screen.getAllByText("Install")[0]!);
  fireEvent.click(await screen.findByText("Include"));
  expect(include).toHaveBeenCalledWith("FluxBlink.h");
  first.unmount();
  const second = render(<View account="two"/>);
  fireEvent.click(screen.getByText(/FLUX Library Manager/));
  await waitFor(() => expect(screen.getAllByText("Install")[0]).toBeEnabled());
  expect(screen.queryByText("Include")).toBeNull();
  second.unmount();
  render(<View account="one"/>);
  fireEvent.click(screen.getByText(/FLUX Library Manager/));
  fireEvent.click(await screen.findByText("Remove"));
  expect(screen.queryByText("Include")).toBeNull();
  vi.stubGlobal("fetch", async () => new Response("damaged"));
  fireEvent.click(screen.getAllByText("Install")[0]!);
  expect(await screen.findByText(/checksum failed/)).toBeVisible();
  expect(screen.queryByText("Include")).toBeNull();
});
