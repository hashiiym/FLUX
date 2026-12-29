import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { FirmwareStudioWorkspace } from "./firmware-studio-workspace";

vi.mock("@/lib/build-artifact", () => ({
  verifySegments: vi.fn(), fingerprint: async () => "test", localBuild: async () => undefined,
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("uses the local route with cloud quota blocked and requires USB confirmation", async () => {
  const fetcher = vi.fn(async (url:string) => url.endsWith("/quota")
    ? Response.json({success:true,data:{available:false}})
    : new Response(JSON.stringify({type:"result",success:true,
      artifact:{segments:[],snapshotId:"local-cli"},metrics:{wallMs:123,totalBinaryBytes:1024}})+"\n"));
  vi.stubGlobal("fetch",fetcher);
  vi.stubGlobal("confirm",()=>true);
  render(<FirmwareStudioWorkspace accountId="test" allowLocal projectId="test-project" devices={[]}
    initialSketches={[]} initialDeviceId="" initialExample="synthetic" brokerHost="example.org" brokerPort={8883}/>);
  const command = (value:string) => {
    const input = screen.getByLabelText("FLUX command");
    fireEvent.change(input,{target:{value}});
    fireEvent.submit(input.closest("form")!);
  };
  command("upload");
  expect(screen.queryByRole("dialog")).toBeNull();
  command("flux compile");
  await screen.findByText("Full flash ZIP");
  const builds = fetcher.mock.calls.map(([url])=>url).filter(url=>!url.endsWith("/quota"));
  expect(builds).toEqual(["/api/v1/projects/test-project/firmware/local"]);
  command("upload");
  expect(screen.getByRole("dialog",{name:"Confirm USB Flash Overwrite"})).toBeVisible();
});
