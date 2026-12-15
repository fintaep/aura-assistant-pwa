# KAIROZ — Engineering roadmap

Single integrated release; internal incremental development. Preserve existing PWA until migration passes tests.

## Scope
- Local-first hybrid AI: Ollama/llama.cpp, optional cloud providers, hardware-aware routing, low-bandwidth streaming, offline voice, local RAG, encrypted memory, opt-in learning and versioned LoRA checkpoints.
- Android, Windows, web and restricted iOS companion; wake word, Tamil/English/Tanglish, calls, messages, reminders, notifications and OS-supported shortcuts.
- Connect: authenticated device pairing, WebRTC screen sharing, remote desktop, Android mirroring, clipboard/file sync, virtual display, webcam, audio, Wake-on-LAN, device handoff and compute offload.
- Agents: mission planning, sandboxed execution, MCP, SKILL.md, browser automation, coding, research, checkpoints, retries, supervisor verification, rollback and approval gates.
- Studio: After Effects, Premiere, Photoshop, Illustrator, Resolve, Blender adapters; reference analysis, editable projects, asset management and quality inspection.
- Vision, optional gesture/AR interfaces, smart home, wearable and robotics adapters, proactive monitoring, scheduled idle-time learning, personal knowledge graph and privacy controls.

## Engineering sequence
1. Audit current source, build logs and upstream licenses; pin compatible dependencies.
2. Establish local core, data schema, authentication and threat model.
3. Implement native clients and transport; integrate upstream adapters without copying incompatible code.
4. Integrate AI, voice, vision, agents, creative tools and device APIs.
5. Test unit, integration, offline, weak network, real-device, permissions, performance, recovery and regression cases.
6. Build signed installers and publish only after acceptance gates pass.

## Release gates
No fake functionality, embedded credentials or unrestricted remote execution. Explicit consent for screen/camera capture and sensitive actions. Private memory never committed. Local models require initial download and adequate hardware; offline quality and iOS permissions are limited. Cloud APIs may cost money. Performance targets require benchmarks. No zero-bug guarantee.

## Status
Roadmap committed; implementation and upstream audit pending. No production release yet.
