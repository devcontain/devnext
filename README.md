# DevNext

**Self-hosted development activity and workflow tracking system.**

DevNext is a personal development activity manager designed to track actual development time, coding sessions and Git commit activity.

Unlike conventional Git contribution statistics, DevNext provides additional context about the time and continuous effort invested in software development.

The collected data is visualized in real time through the Workflow section of my personal portfolio.

**Live visualization:** [devcontain.de](https://devcontain.de/)

---

## Project Objectives

- Track actual development time independently of Git commit frequency.
- Document continuous development activity across multiple projects.
- Provide transparent insights into development sessions and project progress.
- Operate independently of external activity tracking services.
- Build and maintain a self-hosted application infrastructure.

## Features

### Session Management

Development sessions are controlled directly from the PowerShell terminal.

- Start development sessions.
- Pause and resume active sessions.
- End development sessions.
- Automatically calculate net development time.
- Associate development activity with individual projects.

Session management operates independently of Git commits, avoiding unnecessary commits solely for time tracking.

### Git Integration

- Capture successfully pushed Git commits.
- Associate commits with active development sessions.
- Maintain a local delivery queue for commit events.
- Prevent duplicate commit entries.
- Display recent commit activity.

### Development Statistics

- Total and weekly development time.
- Total and weekly session counts.
- Total and weekly commit counts.
- Current session duration.
- Latest completed session.
- Cumulative development history.
- Rolling activity periods independent of calendar years.

The activity visualization supports sessions, commits and development hours.

### Live Monitoring

- Automatic server heartbeat.
- Online and offline status detection.
- Active project identification.
- Live session timer.
- Automatic synchronization with the portfolio frontend.
- Persistent storage of development history.

## Technology Stack

| Technology | Purpose |
|---|---|
| TypeScript | Backend and frontend development |
| Node.js | Backend runtime |
| Express | REST API |
| SQLite | Persistent activity storage |
| Angular | Portfolio visualization |
| SCSS | Responsive user interface |
| SVG | Development activity charts |
| PowerShell | CLI and Git integration |
| PHP | Public synchronization endpoint |
| SSH | Authenticated event transmission |
| Docker | Containerized application runtime |
| GitHub Actions | Automated container builds |
| GitHub Container Registry | Container image distribution |
| Ubuntu Server | Application hosting |
| Proxmox VE | Virtualized infrastructure |
| ALL-INKL | Public web hosting |

## System Architecture

```text
Windows Development Environment
│
├── PowerShell CLI
├── Git Integration
└── Commit Delivery Queue
        │
        │ SSH
        ▼
Ubuntu Virtual Machine / Proxmox VE
│
└── Docker Container
    │
    ├── Node.js / Express API
    ├── Activity Manager
    ├── Session Management
    ├── Statistics Service
    ├── Activity History Service
    ├── SQLite Database
    ├── Heartbeat Service
    └── Synchronization Service
            │
            │ HTTPS
            ▼
ALL-INKL Web Hosting
│
├── PHP Synchronization Endpoint
└── Public JSON Snapshot
        │
        │ HTTPS / Polling
        ▼
Angular Portfolio
│
└── Workflow Visualization
```

## Command Line Interface

Development sessions can be managed without leaving the terminal.

```powershell
portfolio start
portfolio pause
portfolio resume
portfolio end
```

The same command structure is available for other configured projects.

| Command | Description |
|---|---|
| `start` | Start a development session |
| `pause` | Temporarily suspend time tracking |
| `resume` | Continue a paused session |
| `end` | Complete the development session |

## Data Persistence

Development activity is stored in a persistent SQLite database.

The database maintains project information, development sessions, pauses and Git commits.

Docker volumes separate persistent application data from the container lifecycle.

Development statistics and activity history are calculated from the stored records rather than being maintained exclusively as temporary frontend data.

## Security

DevNext implements several measures to restrict access and protect its internal infrastructure:

- SSH key-based authentication.
- Restricted SSH commands for activity transmission.
- Token-authenticated API requests.
- HTTPS synchronization.
- Server-side input and snapshot validation.
- Duplicate event protection.
- Timestamp validation.
- Public project filtering.
- Atomic publication of public status snapshots.
- Restricted container privileges.
- Separation of private application data and public visualization data.

The portfolio retrieves a sanitized public JSON snapshot instead of directly accessing the internal application server or its database.

## CI/CD and Deployment

The application uses a container-based deployment workflow.

```text
Git Push
    │
    ▼
GitHub Actions
    │
    ▼
Docker Image Build
    │
    ▼
GitHub Container Registry
    │
    ▼
Controlled Deployment
    │
    ▼
Ubuntu Virtual Machine
```

Container images are built automatically and published to GitHub Container Registry.

Deployment is initiated manually through a dedicated systemd service. Images are identified by their Git commit hash, enabling controlled and traceable deployments.

The deployment process includes container health verification and container rollback handling.

Persistent application data is retained independently of the deployed image.

## Design Principles

- Self-hosted infrastructure.
- Separation of development activity and Git history.
- Persistent and consistent data storage.
- Minimal external dependencies.
- Separation of backend logic and frontend visualization.
- Controlled application deployment.
- No direct public access to the internal application database.
- Continuous development and incremental improvement.

## Project Status

DevNext is operational and actively used as part of my personal software development workflow.

The system continues to evolve alongside my portfolio and other development projects.

## Motivation

DevNext was created to make the development process itself visible.

A Git repository documents the result of development work, but does not necessarily reflect the actual time, learning effort or continuity behind it.

This project combines software development, infrastructure management, API communication, data persistence, containerization and frontend visualization into a single practical application.

Rather than relying exclusively on existing tracking platforms, DevNext represents an independently designed and implemented solution to a personal development requirement.

---

**Developed and maintained by Sebastian Peters**

[devcontain.de](https://devcontain.de/)