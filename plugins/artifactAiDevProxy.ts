import { loadEnv, type Plugin } from "vite";

export function artifactAiDevProxy(): Plugin {
    let serverEnv: Record<string, string> = {};

    return {
        name: "artifact-ai-dev-proxy",
        configResolved(config) {
            serverEnv = {
                ...loadEnv(config.mode, config.envDir || process.cwd(), ""),
                ...(process.env as Record<string, string>),
            };
        },
        configureServer(server) {
            server.middlewares.use("/api/artifact-ai", async (req, res, next) => {
                if (req.url && req.url !== "/" && !req.url.startsWith("?")) {
                    next();
                    return;
                }
                try {
                    // @ts-expect-error ESM server module lives outside tsconfig include root
                    const { handleArtifactAiRequest } = await import("../server/artifact-ai.mjs");
                    await handleArtifactAiRequest(req, res, serverEnv);
                } catch (error) {
                    console.error("[artifact-ai-dev-proxy]", error);
                    if (!res.headersSent) {
                        res.statusCode = 500;
                        res.setHeader("Content-Type", "application/json; charset=utf-8");
                        res.end(JSON.stringify({ error: "本地 AI 代理启动失败" }));
                    } else if (!res.writableEnded) {
                        res.end();
                    }
                }
            });
        },
    };
}
