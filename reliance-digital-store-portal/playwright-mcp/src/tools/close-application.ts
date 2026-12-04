import { z } from "zod";
import { closeSession } from "../utils/state.js";
import { tracked } from "../utils/tool.js";

export const closeApplicationInput = {
  sessionId: z.string().uuid(),
};

export function closeApplicationTool(args: z.infer<z.ZodObject<typeof closeApplicationInput>>) {
  return tracked("close_application", args.sessionId, {}, async () => {
    await closeSession(args.sessionId);
    return { status: "passed", sessionId: args.sessionId, message: "Browser session closed" };
  });
}
