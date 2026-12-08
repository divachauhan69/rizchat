import mongoose from "mongoose";
import { env } from "./config/env.js";
import { createCallingApp } from "./app.js";
import { CallModel } from "./models/Call.js";
import { DemoUserModel } from "./models/User.js";
import { ensureDemoAccountsSeeded } from "./services/standaloneAuthAdapter.js";

const { httpServer } = createCallingApp();

async function bootstrap() {
  await mongoose.connect(env.MONGODB_URI);
  await Promise.all([DemoUserModel.createIndexes(), CallModel.createIndexes()]);
  await ensureDemoAccountsSeeded();

  httpServer.listen(env.PORT, () => {
    console.log(`[calling-server] listening on http://localhost:${env.PORT} (namespace: ${env.SOCKET_NAMESPACE})`);
  });
}

bootstrap().catch((err) => {
  console.error("[calling-server] failed to start:", err);
  process.exit(1);
});
