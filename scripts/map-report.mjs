import { create, toBinary } from "@bufbuild/protobuf";
import { Mqtt, Mesh } from "@meshtastic/protobufs";
import mqtt from "mqtt";

// ---- 从环境变量读取配置（敏感信息用 GitHub Secrets 注入）----
const NODE_ID_INT = parseInt(process.env.NODE_ID_HEX, 16); // 如 "deadbeef" → 整数
const NODE_ID_STR = "!" + process.env.NODE_ID_HEX;         // 如 "!deadbeef"
const LAT = parseFloat(process.env.LATITUDE);              // 如 "39.9042"
const LON = parseFloat(process.env.LONGITUDE);             // 如 "116.4074"
const ALT = parseInt(process.env.ALTITUDE || "50", 10);
const LONG_NAME = process.env.LONG_NAME || "My Virtual Node";
const SHORT_NAME = process.env.SHORT_NAME || "MVN";

// ---- 中国区域（CN）固定参数 ----
const REGION = 4;          // Config_LoRaConfig_RegionCode.CN = 4
const REGION_TOPIC = "CN"; // 主题中的区域字符串
const HW_MODEL = 37;       // HardwareModel.PORTDUINO = 37
const POSITION_PRECISION = 15;

// ---- 1. 构造 MapReport ----
const mapReport = create(Mqtt.MapReportSchema, {
  longName: LONG_NAME,
  shortName: SHORT_NAME,
  role: 0, // CLIENT
  hwModel: HW_MODEL,
  firmwareVersion: "2.8.0",
  region: REGION,
  modemPreset: 0, // LONG_FAST（默认）
  hasDefaultChannel: true,
  hasOptedReportLocation: true, // 必须为 true，源码中硬编码
  latitudeI: Math.round(LAT * 1e7),
  longitudeI: Math.round(LON * 1e7),
  altitude: ALT,
  positionPrecision: POSITION_PRECISION,
  numOnlineLocalNodes: 1,
});

// ---- 2. 编码 MapReport 为二进制 ----
const mapReportBytes = toBinary(Mqtt.MapReportSchema, mapReport);

// ---- 3. 构造 MeshPacket（portnum = MAP_REPORT_APP = 73）----
const meshPacket = {
  from: NODE_ID_INT,
  to: 0xffffffff, // 广播
  decoded: {
    portnum: 73, // MAP_REPORT_APP
    payload: mapReportBytes,
  },
};

// ---- 4. 包进 ServiceEnvelope ----
const envelope = create(Mqtt.ServiceEnvelopeSchema, {
  packet: meshPacket,
  channelId: "LongFast",   // 主频道全局 ID
  gatewayId: NODE_ID_STR,
});

const envelopeBytes = toBinary(Mqtt.ServiceEnvelopeSchema, envelope);

// ---- 5. 连接 MQTT 并发布到 msh/CN/2/map/ ----
const TOPIC = `msh/${REGION_TOPIC}/2/map/`;

const client = mqtt.connect("mqtts://mqtt.meshtastic.org:8883", {
  connectTimeout: 15000,
  reconnectPeriod: 0, // Actions 里不需要自动重连，一次跑完就退
});

client.on("connect", () => {
  console.log("MQTT connected, publishing MapReport to", TOPIC);
  client.publish(TOPIC, Buffer.from(envelopeBytes), { qos: 0 }, (err) => {
    if (err) {
      console.error("Publish failed:", err);
      client.end();
      process.exit(1);
    }
    console.log("MapReport published successfully.");
    client.end();
    process.exit(0);
  });
});

client.on("error", (err) => {
  console.error("MQTT error:", err);
  client.end();
  process.exit(1);
});