import express from "express";
import path from "path";
import { collectDefaultMetrics, register } from "prom-client";
import { initializeDatabase } from './database/schema';
import { database } from './database/database';
import { SyncService } from './sync/sync-service';
import { HeartbeatService } from './heartbeat/heartbeat-service';

import {
    activityRouter,
    setCommitProcessedCallback
} from './api/activity-route';

const app = express();
const port = Number(process.env.PORT) || 3000;

initializeDatabase();

const syncService = new SyncService(database);

setCommitProcessedCallback(() => {
    void syncService.sync().catch(error => {
        console.error('DevNext: Activity sync failed.', error);
    });
});

const heartbeatService = new HeartbeatService(
    () => syncService.sync()
);

collectDefaultMetrics();

app.use(express.static("public"));
app.use(express.json({ limit: '100kb' }));
app.use('/api/activity', activityRouter);

app.get("/metrics", async (_req, res) => {
    res.set("Content-Type", register.contentType);
    res.end(await register.metrics());
});

app.get("/", (req, res) => {
    const acceptHeader = req.get("accept") || "";

    if (!acceptHeader.includes("text/html")) {
        res.type("text/plain");
        res.send('DevOps Demo "devnext" läuft\n');
        return;
    }

    res.sendFile(path.join(process.cwd(), "public", "index.html"));
});

app.get("/health", (req, res) => {
    res.json({
        status: "ok"
    });
});

app.get("/api/info", (req, res) => {
    res.json({
        application: "devnext",
        version: "1.0.0"
    });
});

app.get("/security/runner", (req, res) => {
    res.json({
        description: "GitHub Runner auf VM 200",

        vm_start: {
            behavior: "Runner startet automatisch mit VM 200"
        },

        runner_stop: {
            command: "sudo systemctl stop actions.runner.devcontain-devnext-deploy.devops.service"
        },

        runner_check: {
            command: "sudo systemctl status actions.runner.devcontain-devnext-deploy.devops.service --no-pager",
            expected: "Active: inactive (dead)"
        },

        vm_shutdown: {
            command: "sudo shutdown -h now"
        }
    });
});

const server = app.listen(port, () => {
    console.log(`Server läuft auf http://localhost:${port}`);

    if (syncService.isConfigured()) {
        heartbeatService.start();
    } else {
        console.log('DevNext: Sync not configured.');
    }
});

process.on("SIGTERM", () => {
    console.log("SIGTERM empfangen – Server wird beendet.");

    heartbeatService.stop();

    server.close(async () => {
        try {
            await syncService.shutdown();
        } catch (error) {
            console.error('DevNext: Final sync failed.', error);
        } finally {
            database.close();

            console.log("Server sauber beendet.");
            process.exit(0);
        }
    });
});