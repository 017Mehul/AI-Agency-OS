import {bearerToken,getAuthenticatedUser} from "../lib/supabase.js";
import {getMission,runNextTask} from "../lib/mission-engine.js";
import {requireDraftProvider} from "../lib/draft-mode.js";

export const methods = ["POST"];
export default async function(req,res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow","POST");
    return res.status(405).json({error:"Method not allowed"});
  }
  try {
    const token = bearerToken(req);
    if (!token) return res.status(401).json({error:"Sign in to run a single draft step"});
    const user = await getAuthenticatedUser(token);
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    if (typeof body.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.id)) {
      return res.status(400).json({error:"A valid mission ID is required"});
    }
    const data = await getMission(body.id,token);
    if (data.mission.created_by !== user.id) return res.status(403).json({error:"Forbidden"});
    if (data.mission.status === "waiting_approval") {
      return res.json({status:"waiting_approval",approvals:data.approvals.filter(a=>a.status==="pending")});
    }
    if (!["planning_complete","running"].includes(data.mission.status)) {
      return res.status(409).json({error:"Mission is not ready to run"});
    }
    if (data.tasks.some(task=>task.status==="running")) {
      return res.json({status:"running",alreadyInProgress:true});
    }
    requireDraftProvider();
    const result = await runNextTask(data.mission);
    // Task output stays on the owner-authenticated mission detail, not this write response.
    return res.json({status:result.status,task_id:result.task_id??null,approval_id:result.approval_id??null});
  } catch(error) {
    if (error?.code === "DRAFT_PROVIDER_DISABLED") return res.status(503).json({error:"Draft execution is disabled on this deployment"});
    if (error instanceof SyntaxError) return res.status(400).json({error:"Invalid JSON"});
    if (error?.message === "Invalid or expired Supabase session") return res.status(401).json({error:"Sign in again"});
    if (error?.message === "Mission not found") return res.status(404).json({error:"Mission not found"});
    return res.status(500).json({error:"Mission step failed"});
  }
}
