import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mqtt, Mesh } from "@meshtastic/protobufs";
import mqtt from "mqtt";
import crypto from "crypto";

// =====================================================================
// 枚举对照表（保留，方便改节点时查）
// =====================================================================
const ROLE = {
    CLIENT: 0, CLIENT_MUTE: 1, ROUTER: 2, ROUTER_CLIENT: 3,
    REPEATER: 4, TRACKER: 5, SENSOR: 6, TAK: 7,
    CLIENT_HIDDEN: 8, LOST_AND_FOUND: 9, TAK_TRACKER: 10,
    ROUTER_LATE: 11, CLIENT_BASE: 12,
};

const HW_MODEL = {
    UNSET: 0, TLORA_V2: 1, TLORA_V2_1_1P6: 2, TLORA_V1: 3,
    TBEAM: 4, HELTEC_V2_0: 5, TBEAM_V0_7: 6, NANO_G1: 7,
    TLORA_V2_1_1P8: 8, TLORA_V1_1P3: 9, RAK4631: 10,
    HELTEC_V2_1: 11, HELTEC_V1: 12, LILYGO_TBEAM_S3_CORE: 13,
    RAK11200: 14, NANO_G1_EXPLORER: 15, NANO_G2_ULTRA: 16,
    LORA_TYPE: 17, WIPHONE: 18, WIO_WM1110: 19, RAK2560: 20,
    HELTEC_HRU_3601: 21, STATION_G1: 25, RAK11310: 26,
    SENSELORA_RP2040: 27, SENSELORA_S3: 28, CANARYONE: 29,
    RP2040_LORA: 30, STATION_G2: 31, LORA_RELAY_V1: 32,
    NRF52840_PCA10059: 33, DENEYAP: 34, T_ECHO: 35,
    T_ECHO_LITE: 36, HELTEC_V3: 37, HELTEC_WSL_V3: 38,
    BETAFPV_2400_TX: 39, BETAFPV_900_NANO_TX: 40, RPI_PICO: 41,
    HELTEC_WIRELESS_TRACKER: 42, HELTEC_WIRELESS_PAPER: 43,
    T_DECK: 44, T_DECK_PRO: 45, T_DECK_MAX: 46,
    PORTDUINO: 37,
};

const MODEM_PRESET = {
    LONG_FAST: 0, LONG_SLOW: 1, VERY_LONG_SLOW: 2, MEDIUM_SLOW: 3,
    MEDIUM_FAST: 4, SHORT_SLOW: 5, SHORT_FAST: 6, LONG_MODERATE: 7, SHORT_TURBO: 8,
};

const REGION = {
    UNSET: 0, US: 1, EU_433: 2, EU_868: 3, CN: 4, JP: 5, ANZ: 6,
    KR: 7, TW: 8, RU: 9, IN: 10, NZ_865: 11, TH: 12, LORA_24: 13,
    UA_433: 14, UA_868: 15, MY_433: 16, MY_919: 17, SG_923: 18,
    PH_433: 19, PH_868: 20, PH_915: 21, ANZ_433: 22, KZ_433: 23,
    KZ_863: 24, NP_865: 25, BR_902: 26,
};

const REGION_TOPIC_BY_REGION = {
    [REGION.UNSET]: "UNSET", [REGION.US]: "US", [REGION.EU_433]: "EU_433",
    [REGION.EU_868]: "EU_868", [REGION.CN]: "CN", [REGION.JP]: "JP",
    [REGION.ANZ]: "ANZ", [REGION.KR]: "KR", [REGION.TW]: "TW",
    [REGION.RU]: "RU", [REGION.IN]: "IN", [REGION.NZ_865]: "NZ_865",
    [REGION.TH]: "TH", [REGION.LORA_24]: "LORA_24", [REGION.UA_433]: "UA_433",
    [REGION.UA_868]: "UA_868", [REGION.MY_433]: "MY_433", [REGION.MY_919]: "MY_919",
    [REGION.SG_923]: "SG_923", [REGION.PH_433]: "PH_433", [REGION.PH_868]: "PH_868",
    [REGION.PH_915]: "PH_915", [REGION.ANZ_433]: "ANZ_433", [REGION.KZ_433]: "KZ_433",
    [REGION.KZ_863]: "KZ_863", [REGION.NP_865]: "NP_865", [REGION.BR_902]: "BR_902",
};

// =====================================================================
// Liam Cottle 地图专用：默认频道密钥（AQ== → 内置密钥）
// =====================================================================
const DEFAULT_KEY = Buffer.from("d4f1bb3a20290759f0bcffabcf4e6901", "hex");

// =====================================================================
// 节点列表（30 个，保持你之前的配置）
// =====================================================================
const NODES = [
  { nodeId: "a0000001", lat: 39.9042, lon: 116.4074, alt: 50,  longName: "pian-01 Beijing",      shortName: "P01", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000002", lat: 31.2304, lon: 121.4737, alt: 50,  longName: "pian-02 Shanghai",     shortName: "P02", role: 2,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000003", lat: 23.1291, lon: 113.2644, alt: 50,  longName: "pian-03 Guangzhou",    shortName: "P03", role: 5,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000004", lat: 22.5431, lon: 114.0579, alt: 50,  longName: "pian-04 Shenzhen",     shortName: "P04", role: 12, hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000005", lat: 30.5728, lon: 104.0668, alt: 50,  longName: "pian-05 Chengdu",      shortName: "P05", role: 0,  hwModel: 0,  firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000006", lat: 30.2741, lon: 120.1551, alt: 50,  longName: "pian-06 Hangzhou",     shortName: "P06", role: 0,  hwModel: 4,  firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000007", lat: 30.5928, lon: 114.3055, alt: 50,  longName: "pian-07 Wuhan",        shortName: "P07", role: 0,  hwModel: 43, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000008", lat: 34.3416, lon: 108.9398, alt: 50,  longName: "pian-08 Xi'an",        shortName: "P08", role: 0,  hwModel: 37, firmwareVersion: "2.7.15",     region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000009", lat: 32.0603, lon: 118.7969, alt: 50,  longName: "pian-09 Nanjing",      shortName: "P09", role: 0,  hwModel: 37, firmwareVersion: "pian-fw-09", region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000000a", lat: 39.3434, lon: 117.3616, alt: 50,  longName: "pian-10 Tianjin",      shortName: "P10", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 1, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000000b", lat: 31.2989, lon: 120.5853, alt: 50,  longName: "pian-11 Suzhou",       shortName: "P11", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 8, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000000c", lat: 29.5630, lon: 106.5516, alt: 50,  longName: "pian-12 Chongqing",    shortName: "P12", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 10, channelId: "LongFast" },
  { nodeId: "a000000d", lat: 28.2282, lon: 112.9388, alt: 50,  longName: "pian-13 Changsha",     shortName: "P13", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 11, channelId: "LongFast" },
  { nodeId: "a000000e", lat: 36.0671, lon: 120.3826, alt: 50,  longName: "pian-14 Qingdao",      shortName: "P14", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 12, channelId: "LongFast" },
  { nodeId: "a000000f", lat: 34.7466, lon: 113.6254, alt: 50,  longName: "pian-15 Zhengzhou",    shortName: "P15", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 14, channelId: "LongFast" },
  { nodeId: "a0000010", lat: 29.8683, lon: 121.5440, alt: 50,  longName: "pian-16 Ningbo",       shortName: "P16", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 15, channelId: "LongFast" },
  { nodeId: "a0000011", lat: 23.0207, lon: 113.7518, alt: 50,  longName: "pian-17 Dongguan",     shortName: "P17", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 16, channelId: "LongFast" },
  { nodeId: "a0000012", lat: 41.8057, lon: 123.4315, alt: 50,  longName: "pian-18 Shenyang",     shortName: "P18", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000013", lat: 38.9140, lon: 121.6147, alt: 50,  longName: "pian-19 Dalian",       shortName: "P19", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000014", lat: 24.4798, lon: 118.0894, alt: 50,  longName: "pian-20 Xiamen",       shortName: "P20", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000015", lat: 26.0745, lon: 119.2965, alt: 500, longName: "pian-21 Fuzhou",       shortName: "P21", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000016", lat: 36.6512, lon: 117.1201, alt: 10,  longName: "pian-22 Jinan",        shortName: "P22", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000017", lat: 25.0389, lon: 102.7183, alt: 200, longName: "pian-23 Kunming",      shortName: "P23", role: 6,  hwModel: 10, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000018", lat: 45.8038, lon: 126.5349, alt: 210, longName: "pian-24 Harbin",       shortName: "P24", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 4, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000019", lat: 43.8171, lon: 125.3235, alt: 220, longName: "pian-25 Changchun",    shortName: "P25", role: 3,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001a", lat: 38.0428, lon: 114.5149, alt: 230, longName: "pian-26 Shijiazhuang", shortName: "P26", role: 0,  hwModel: 35, firmwareVersion: "2.5.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001b", lat: 37.8706, lon: 112.5489, alt: 240, longName: "pian-27 Taiyuan",      shortName: "P27", role: 11, hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 2, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001c", lat: 28.6820, lon: 115.8579, alt: 260, longName: "pian-28 Nanchang",     shortName: "P28", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 12, channelId: "LongFast" },
  { nodeId: "a000001d", lat: 26.6470, lon: 106.6302, alt: 270, longName: "pian-29 Guiyang",      shortName: "P29", role: 0,  hwModel: 37, firmwareVersion: "pian-fw-29", region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001e", lat: 22.8170, lon: 108.3665, alt: 280, longName: "pian-30 Nanning",      shortName: "P30", role: 8,  hwModel: 44, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 6, positionPrecision: 15, channelId: "LongFast" },
];

// =====================================================================
// 校验
// =====================================================================
const REQUIRED_FIELDS = [
    "nodeId", "lat", "lon", "alt",
    "longName", "shortName",
    "role", "hwModel", "firmwareVersion",
    "region", "regionTopic", "modemPreset",
    "positionPrecision", "channelId",
];

function validateNode(node) {
    for (const f of REQUIRED_FIELDS) {
        if (node[f] === undefined || node[f] === null || node[f] === "") {
            throw new Error(`Missing required field "${f}"`);
        }
    }
    const expected = REGION_TOPIC_BY_REGION[node.region];
    if (expected && expected !== node.regionTopic) {
        throw new Error(
            `region(${node.region}) requires regionTopic "${expected}", got "${node.regionTopic}"`
        );
    }
}

// =====================================================================
// 报文构造
//
// Liam 地图采集器（src/mqtt.js）的硬约束：
//   1) 只认已知 portnum：3 POSITION / 4 NODEINFO / 73 MAP_REPORT / 67 TELEMETRY ...
//   2) POSITION 分支用的是 prisma.node.updateMany()，节点行不存在时什么都不写
//      —— 所以必须先有一条能 upsert 出节点行的包（NODEINFO 或 MAP_REPORT）
//   3) 服务端启动参数带 --drop-packets-not-ok-to-mqtt，Data.bitfield 必须带 OK_TO_MQTT(bit0)
//   4) 默认频道密钥 1PG7OiApB1nwvP+rz05pAQ==；nonce = id 在 offset 0、from 在 offset 8
//   5) 主题订阅是 msh/#，收不到 = 上面任何一条不满足，且失败全是静默的
// =====================================================================
const PORTNUM = {
    POSITION_APP: 3,
    MAP_REPORT_APP: 73,
};
const OK_TO_MQTT_BITFIELD = 1;

/**
 * Meshtastic 的 AES-CTR nonce 布局（16 字节）：
 *   [0..3]   packet id, little endian
 *   [4..7]   0（id 是 uint32，高 32 位为 0）
 *   [8..11]  from node num, little endian
 *   [12..15] block counter = 0
 * from 写到 offset 4 是最常见的错：采集端解出来是乱码，Data.decode 抛错，
 * catch 之后整条报文被静默丢弃，日志里什么都看不到。
 */
function encryptData(key, packetId, from, dataBytes) {
    const nonce = Buffer.alloc(16);
    nonce.writeUInt32LE(packetId >>> 0, 0);
    nonce.writeUInt32LE(from >>> 0, 8);
    const cipher = crypto.createCipheriv("aes-128-ctr", key, nonce);
    return Buffer.concat([cipher.update(dataBytes), cipher.final()]);
}

/** 按采集端同样算法解回来，仅用于自检 */
function decryptData(key, packetId, from, encrypted) {
    const nonce = Buffer.alloc(16);
    nonce.writeUInt32LE(packetId >>> 0, 0);
    nonce.writeUInt32LE(from >>> 0, 8);
    const decipher = crypto.createDecipheriv("aes-128-ctr", key, nonce);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

/** 把任意 Data 载荷封成 ServiceEnvelope（默认密钥加密，等价固件 encryption_enabled=true） */
function buildSealedEnvelope(node, portnum, payloadBytes) {
    validateNode(node);

    const nodeHex = String(node.nodeId).replace(/^!/, "");
    const nodeIdInt = parseInt(nodeHex, 16);
    if (Number.isNaN(nodeIdInt)) throw new Error(`Invalid nodeId: ${node.nodeId}`);

    const data = create(Mesh.DataSchema, {
        portnum,
        payload: payloadBytes,
        bitfield: OK_TO_MQTT_BITFIELD,
    });
    const dataBytes = toBinary(Mesh.DataSchema, data);

    const packetId = crypto.randomInt(1, 0xFFFFFFFF);
    const encrypted = encryptData(DEFAULT_KEY, packetId, nodeIdInt, dataBytes);

    const meshPacket = create(Mesh.MeshPacketSchema, {
        from: nodeIdInt,
        to: 0xFFFFFFFF,
        id: packetId,
        channel: 0,
        hopLimit: 3,
        hopStart: 3,
        wantAck: false,
        payloadVariant: { case: "encrypted", value: encrypted },
    });

    const envelope = create(Mqtt.ServiceEnvelopeSchema, {
        packet: meshPacket,
        channelId: node.channelId,
        gatewayId: `!${nodeHex}`,
    });

    const envelopeBytes = toBinary(Mqtt.ServiceEnvelopeSchema, envelope);

    // 自检：按采集端的方式解回来，portnum / bitfield / 载荷都必须对得上
    const check = fromBinary(Mqtt.ServiceEnvelopeSchema, envelopeBytes);
    const variant = check.packet && check.packet.payloadVariant;
    if (!variant || variant.case !== "encrypted" || variant.value.length === 0) {
        throw new Error(`Envelope self-check failed for !${nodeHex}: encrypted payload missing`);
    }
    const roundTrip = fromBinary(
        Mesh.DataSchema,
        decryptData(DEFAULT_KEY, check.packet.id, check.packet.from, variant.value)
    );
    if (roundTrip.portnum !== portnum ||
        roundTrip.payload.length === 0 ||
        roundTrip.bitfield !== OK_TO_MQTT_BITFIELD) {
        throw new Error(`Envelope self-check failed for !${nodeHex}: cannot decrypt own packet`);
    }

    return { nodeHex, envelopeBytes };
}

function requireLatLon(node) {
    const lat = Number(node.lat);
    const lon = Number(node.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new Error(`Invalid lat/lon for node ${node.nodeId}`);
    }
    return { lat, lon };
}

/** MAP_REPORT_APP：一条包同时 upsert 出节点行并写入名称/型号/位置，不依赖先有 NODEINFO */
function buildMapReportEnvelope(node) {
    const { lat, lon } = requireLatLon(node);

    const mapReport = create(Mqtt.MapReportSchema, {
        longName: node.longName,
        shortName: node.shortName,
        role: node.role,
        hwModel: node.hwModel,
        firmwareVersion: node.firmwareVersion,
        region: node.region,
        modemPreset: node.modemPreset,
        hasDefaultChannel: true,
        hasOptedReportLocation: true,
        latitudeI: Math.round(lat * 1e7),
        longitudeI: Math.round(lon * 1e7),
        altitude: node.alt,
        positionPrecision: node.positionPrecision,
        numOnlineLocalNodes: 1,
    });

    const { nodeHex, envelopeBytes } = buildSealedEnvelope(
        node, PORTNUM.MAP_REPORT_APP, toBinary(Mqtt.MapReportSchema, mapReport)
    );

    return {
        nodeHex,
        topic: `msh/${node.regionTopic}/2/map/`,
        envelopeBytes,
        node,
    };
}

/** POSITION_APP：地图 FAQ 里说的 "sent a valid position to MQTT"，走固件真实主题 */
function buildPositionEnvelope(node) {
    const { lat, lon } = requireLatLon(node);

    const position = create(Mesh.PositionSchema, {
        latitudeI: Math.round(lat * 1e7),
        longitudeI: Math.round(lon * 1e7),
        altitude: node.alt,
        precisionBits: node.positionPrecision,
        time: Math.floor(Date.now() / 1000),
    });

    const { nodeHex, envelopeBytes } = buildSealedEnvelope(
        node, PORTNUM.POSITION_APP, toBinary(Mesh.PositionSchema, position)
    );

    return {
        nodeHex,
        topic: `msh/${node.regionTopic}/2/e/${node.channelId}/!${nodeHex}`,
        envelopeBytes,
        node,
    };
}


// =====================================================================
// 连接 Liam Cottle 地图的专用 MQTT 服务器
// =====================================================================
const client = mqtt.connect("mqtt://mqtt.meshtastic.liamcottle.net:1883", {
    username: "uplink",
    password: "uplink",
    connectTimeout: 15000,
    reconnectPeriod: 0,
});

function publishOne(topic, payload) {
    return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 0 }, (err) => (err ? reject(err) : resolve()));
    });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function publishAll(build, label) {
    let ok = 0, fail = 0;
    for (const node of NODES) {
        try {
            const { nodeHex, topic, envelopeBytes } = build(node);
            await publishOne(topic, Buffer.from(envelopeBytes));
            console.log(`  [OK/${label}] !${nodeHex} -> ${topic}`);
            ok++;
        } catch (e) {
            console.error(`  [FAIL/${label}] !${node.nodeId}: ${e.message}`);
            fail++;
        }
    }
    return { ok, fail };
}

client.on("connect", async () => {
    console.log(`Connected. Publishing ${NODES.length} node(s) to Liam Cottle map...`);

    // 一、MAP_REPORT：负责 upsert 出节点行（采集端 POSITION 分支只 updateMany，不会建行）
    const mr = await publishAll(buildMapReportEnvelope, "map-report");

    // 采集端 handler 是 async 且不阻塞下一条报文，等节点行落库后再发位置
    await sleep(3000);

    // 二、POSITION：地图判定"有有效位置"的主路径
    const pos = await publishAll(buildPositionEnvelope, "position");

    const ok = mr.ok + pos.ok;
    const fail = mr.fail + pos.fail;
    console.log(`Done. Success: ${ok}, Failed: ${fail}`);

    // 等 DISCONNECT 真正发完再退出，避免 QoS0 尾巴被 process.exit 截掉
    const code = fail === 0 ? 0 : 1;
    client.end(false, {}, () => process.exit(code));
    setTimeout(() => process.exit(code), 5000).unref();
});

client.on("error", (err) => {
    console.error("MQTT error:", err);
    client.end();
    process.exit(1);
});