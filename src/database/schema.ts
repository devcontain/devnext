import { database } from './database';

/**
 * Initializes the database tables and their relationships.
 * @returns {void}
 */
export function initializeDatabase(): void {
    database.exec(`
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            repository TEXT NOT NULL UNIQUE
        );

        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY,
            project_id INTEGER NOT NULL,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            start_commit TEXT NOT NULL,
            end_commit TEXT,
            FOREIGN KEY (project_id) REFERENCES projects(id)
        );

        CREATE TABLE IF NOT EXISTS commits (
            id INTEGER PRIMARY KEY,
            session_id INTEGER NOT NULL,
            commit_hash TEXT NOT NULL UNIQUE,
            message TEXT NOT NULL,
            committed_at TEXT NOT NULL,
            FOREIGN KEY (session_id) REFERENCES sessions(id)
        );

        CREATE TABLE IF NOT EXISTS pauses (
            id INTEGER PRIMARY KEY,
            session_id INTEGER NOT NULL,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            FOREIGN KEY (session_id) REFERENCES sessions(id)
        );

        CREATE TABLE IF NOT EXISTS processed_commands (
            hash TEXT PRIMARY KEY,
            processed_at TEXT NOT NULL
        );
    `);
}