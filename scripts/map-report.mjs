import { create, toBinary } from "@bufbuild/protobuf";
import { Mqtt } from "@meshtastic/protobufs";
import mqtt from "mqtt";

// ---- 读取节点数组 ----
const raw = process.env.MESHTASTIC_NODES;
if (!raw) {
  console.error("MESHTASTIC_NODES secret is missing.");
  process.exit(1);
}

let nodes;
try {
  nodes = JSON.parse(raw);
} catch (e) {
  console.error("MESHTASTIC_NODES is not valid JSON:", e.message);
  process.exit(1);
}

if (!Array.isArray(nodes) || nodes.length === 0) {
  console.error("MESHTASTIC_NODES must be a non-empty JSON array.");
  process.exit(1);
}

// ---- 可选的全局默认值（JSON 对象），覆盖下面的内置默认 ----
let globalDefaults = {};
if (process.env.MESHTASTIC_DEFAULTS) {
  try {
    globalDefaults = JSON.parse(process.env.MESHTASTIC_DEFAULTS);
  } catch (e) {
    console.error("MESHTASTIC_DEFAULTS is not valid JSON:", e.message);
    process.exit(1);
  }
}

// ---- 内置默认值（中国区域）----
const BUILTIN_DEFAULTS = {
  alt: 50,
  region: 4,             // CN
  modemPreset: 0,        // LONG_FAST
  hwModel: 37,           // PORTDUINO
  role: 0,               // CLIENT
  firmwareVersion: "2.8.0",
  positionPrecision: 15,
  channelId: "LongFast",
};

// ---- region 枚举 → 主题区域字符串 ----
const REGION_TOPIC_MAP = {
  0: "UNSET",
  1: "US",
  2: "EU_433",
  3: "EU_868",
  4: "CN",
  5: "JP",
  6: "ANZ",
  7: "KR",
  8: "TW",
  9: "RU",
  10: "IN",
  11: "NZ_865",
  12: "TH",
  13: "LORA_24",
  14: "UA_433",
  15: "UA_868",
  16: "MY_433",
  17: "MY_919",
  18: "SG_923",
  19: "PH_433",
  20: "PH_868",
  21: "PH_915",
  22: "ANZ_433",
  23: "KZ_433",
  24: "KZ_863",
  25: "NP_865",
  26: "BR_902",
};

// ---- 合并默认值：内置 < 全局 Secret < 单节点 ----
function resolveDefaults(node) {
  const merged = { ...BUILTIN_DEFAULTS, ...globalDefaults, ...node };

  // 名称默认动态生成，避免多节点重名
  if (!merged.longName) merged.longName = `Node ${node.nodeId}`;
  if (!merged.shortName) merged.shortName = String(node.nodeId).slice(0, 4).toUpperCase();

  // regionTopic 默认由 region 推导，除非显式指定
  if (!merged.regionTopic) {
    merged.regionTopic = REGION_TOPIC_MAP[merged.region] ?? "CN";
  }

  return merged;
}

// ---- 构造单个节点的 ServiceEnvelope ----
function buildEnvelope(node) {
  const cfg = resolveDefaults(node);

  const nodeHex = String(cfg.nodeId).replace(/^!/, "");
  const nodeIdInt = parseInt(nodeHex, 16);
  if (Number.isNaN(nodeIdInt)) throw new Error(`Invalid nodeId: ${cfg.nodeId}`);

  const lat = Number(cfg.lat);
  const lon = Number(cfg.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`Invalid lat/lon for node ${nodeHex}`);
  }

  const mapReport = create(Mqtt.MapReportSchema, {
    longName: cfg.longName,
    shortName: cfg.shortName,
    role: cfg.role,
    hwModel: cfg.hwModel,
    firmwareVersion: cfg.firmwareVersion,
    region: cfg.region,
    modemPreset: cfg.modemPreset,
    hasDefaultChannel: true,
    hasOptedReportLocation: true, // 必须为 true
    latitudeI: Math.round(lat * 1e7),
    longitudeI: Math.round(lon * 1e7),
    altitude: cfg.alt,
    positionPrecision: cfg.positionPrecision,
    numOnlineLocalNodes: 1,
  });

  const mapReportBytes = toBinary(Mqtt.MapReportSchema, mapReport);

  const meshPacket = {
    from: nodeIdInt,
    to: 0xffffffff,
    decoded: { portnum: 73, payload: mapReportBytes }, // MAP_REPORT_APP = 73
  };

  const envelope = create(Mqtt.ServiceEnvelopeSchema, {
    packet: meshPacket,
    channelId: cfg.channelId,
    gatewayId: `!${nodeHex}`,
  });

  const envelopeBytes = toBinary(Mqtt.ServiceEnvelopeSchema, envelope);
  const topic = `msh/${cfg.regionTopic}/2/map/`;

  return { nodeHex, topic, envelopeBytes, cfg };
}

// ---- MQTT ----
const client = mqtt.connect("mqtts://mqtt.meshtastic.org:8883", {
  connectTimeout: 15000,
  reconnectPeriod: 0,
});

function publishOne(topic, payload) {
  return new Promise((resolve, reject) => {
    client.publish(topic, payload, { qos: 0 }, (err) => (err ? reject(err) : resolve()));
  });
}

client.on("connect", async () => {
  console.log(`Connected. Publishing ${nodes.length} node(s)...`);
  let ok = 0, fail = 0;

  for (const node of nodes) {
    try {
      const { nodeHex, topic, envelopeBytes, cfg } = buildEnvelope(node);
      await publishOne(topic, Buffer.from(envelopeBytes));
      console.log(`  [OK] !${nodeHex} (${cfg.shortName}/${cfg.longName}) -> ${topic}`);
      ok++;
    } catch (e) {
      console.error(`  [FAIL] ${JSON.stringify(node)}: ${e.message}`);
      fail++;
    }
  }

  console.log(`Done. Success: ${ok}, Failed: ${fail}`);
  client.end();
  process.exit(fail === 0 ? 0 : 1);
});

client.on("error", (err) => {
  console.error("MQTT error:", err);
  client.end();
  process.exit(1);
});