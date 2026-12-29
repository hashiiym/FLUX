import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { scanSketchForEmbeddedCredentials } from "@/lib/cloud-compile";
import { sketchFileSchema } from "@/lib/firmware-studio";
import { compileLocal, localRequestAllowed } from "@/lib/local-compile";

export const runtime = "nodejs";
const schema = z.object({boardFqbn:z.literal("esp32:esp32:esp32"),files:z.array(sketchFileSchema).min(1).max(12)}).strict();

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const fail = (message: string, status: number) => Response.json({error:{message}}, {status});
  if (!localRequestAllowed(req)) return fail("Local compilation requires Start-FLUX.cmd on this computer.",403);
  const {id} = await context.params;
  const supabase = await createServerSupabaseClient();
  if (!supabase || !(await supabase.auth.getUser()).data.user) return fail("Sign in required.",401);
  if (!(await getProjectByIdForUser(supabase,id)).success) return fail("Project unavailable.",404);
  if (Number(req.headers.get("content-length")) > 1048576) return fail("Sketch is too large.",413);
  const input = schema.safeParse(await req.json().catch(()=>null));
  if (!input.success) return fail("Invalid ESP32 sketch.",400);
  const {files} = input.data;
  if (!scanSketchForEmbeddedCredentials(files).ok) return fail("Remove embedded credentials before compiling. Use USB provisioning.",400);
  try {
    const {log,artifact,metrics} = await compileLocal(files,req.signal);
    return new Response(JSON.stringify({type:"log",line:log})+"\n"+
      JSON.stringify({type:"result",success:true,artifact,metrics})+"\n",
      {headers:{"Content-Type":"application/x-ndjson","Cache-Control":"no-store"}});
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Local compilation failed.",422);
  }
}
