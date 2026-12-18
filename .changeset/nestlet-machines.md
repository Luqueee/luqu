---
'@tinfra/workspaces': minor
---

The Nestlet runtime runs each workspace as a Nestlet machine through the `nestlet` package (optional peer, 0.3.0) instead of `@nestlet/client` 0.1.1, whose lease API Nestlet removed. The host must serve machines (`system`, with NAT) and offer the `tcp_forward` capability; a host without them fails with `NestletCapabilityError`.
