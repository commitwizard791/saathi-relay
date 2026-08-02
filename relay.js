/**
 * Local mesh relay engine — propagates emergency packets via BroadcastChannel
 * Simulates community relay when devices share the same origin (multi-tab / LAN demo)
 */
import {
  saveRequest,
  getRequest,
  saveResponse,
  addRelayLogEntry,
  generateId,
} from './db.js';

const CHANNEL_NAME = 'saathi-relay-mesh';
const PACKET_TTL = 8;
const SEEN_CACHE_MAX = 200;

export const PACKET_TYPES = {
  EMERGENCY_REQUEST: 'EMERGENCY_REQUEST',
  HELPER_RESPONSE: 'HELPER_RESPONSE',
  STATUS_UPDATE: 'STATUS_UPDATE',
  HEARTBEAT: 'HEARTBEAT',
};

let channel = null;
let nodeId = null;
let seenPackets = new Set();
let listeners = new Set();
let relayStats = { received: 0, forwarded: 0, delivered: 0 };

export function getRelayStats() {
  return { ...relayStats, nodeId };
}

export function onRelayEvent(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function emit(event) {
  listeners.forEach((cb) => cb(event));
}

function pruneSeenCache() {
  if (seenPackets.size > SEEN_CACHE_MAX) {
    const arr = [...seenPackets];
    seenPackets = new Set(arr.slice(-SEEN_CACHE_MAX / 2));
  }
}

export function initRelay(profile) {
  nodeId = profile?.nodeId || generateId();

  if (typeof BroadcastChannel === 'undefined') {
    console.warn('BroadcastChannel unavailable — relay limited to this device');
    return nodeId;
  }

  if (channel) channel.close();
  channel = new BroadcastChannel(CHANNEL_NAME);

  channel.onmessage = async (e) => {
    const packet = e.data;
    if (!packet?.id || seenPackets.has(packet.id)) return;

    seenPackets.add(packet.id);
    pruneSeenCache();
    relayStats.received++;

    await addRelayLogEntry({
      id: generateId(),
      packetId: packet.id,
      type: packet.type,
      action: 'received',
      fromNode: packet.originNode,
      hop: packet.ttl,
      timestamp: Date.now(),
    });

    emit({ type: 'received', packet });

    await handleIncomingPacket(packet);

    if (packet.ttl > 1) {
      forwardPacket({ ...packet, ttl: packet.ttl - 1, relayNode: nodeId });
    }
  };

  return nodeId;
}

function forwardPacket(packet) {
  if (!channel) return;
  channel.postMessage(packet);
  relayStats.forwarded++;

  addRelayLogEntry({
    id: generateId(),
    packetId: packet.id,
    type: packet.type,
    action: 'forwarded',
    fromNode: nodeId,
    hop: packet.ttl,
    timestamp: Date.now(),
  });

  emit({ type: 'forwarded', packet });
}

export function broadcastPacket(type, payload, ttl = PACKET_TTL) {
  const packet = {
    id: generateId(),
    type,
    payload,
    originNode: nodeId,
    relayNode: null,
    ttl,
    timestamp: Date.now(),
  };

  seenPackets.add(packet.id);

  if (channel) {
    channel.postMessage(packet);
    relayStats.forwarded++;
  }

  addRelayLogEntry({
    id: generateId(),
    packetId: packet.id,
    type,
    action: 'sent',
    fromNode: nodeId,
    hop: ttl,
    timestamp: Date.now(),
  });

  emit({ type: 'sent', packet });
  return packet;
}

async function handleIncomingPacket(packet) {
  switch (packet.type) {
    case PACKET_TYPES.EMERGENCY_REQUEST: {
      const existing = await getRequest(packet.payload.id);
      if (!existing) {
        await saveRequest(packet.payload);
        relayStats.delivered++;
        emit({ type: 'new_request', request: packet.payload });
      }
      break;
    }
    case PACKET_TYPES.HELPER_RESPONSE: {
      await saveResponse(packet.payload);
      relayStats.delivered++;
      emit({ type: 'new_response', response: packet.payload });
      break;
    }
    case PACKET_TYPES.STATUS_UPDATE: {
      const req = await getRequest(packet.payload.id);
      if (req) {
        await saveRequest({ ...req, ...packet.payload.updates });
        emit({ type: 'request_updated', request: { ...req, ...packet.payload.updates } });
      }
      break;
    }
    default:
      break;
  }
}

export function relayEmergencyRequest(request) {
  return broadcastPacket(PACKET_TYPES.EMERGENCY_REQUEST, request);
}

export function relayHelperResponse(response) {
  return broadcastPacket(PACKET_TYPES.HELPER_RESPONSE, response);
}

export function relayStatusUpdate(requestId, updates) {
  return broadcastPacket(PACKET_TYPES.STATUS_UPDATE, { id: requestId, updates });
}

export function sendHeartbeat(role) {
  return broadcastPacket(
    PACKET_TYPES.HEARTBEAT,
    { nodeId, role, timestamp: Date.now() },
    2
  );
}
