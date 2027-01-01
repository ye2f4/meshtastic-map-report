import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mqtt, Mesh } from "@meshtastic/protobufs";
import mqtt from "mqtt";

// =====================================================================
// 枚举对照表
// =====================================================================

/** 设备角色 Role（config.device.role） */
const ROLE = {
    CLIENT: 0,          // 普通客户端
    CLIENT_MUTE: 1,     // 客户端，不转发
    ROUTER: 2,          // 路由器
    ROUTER_CLIENT: 3,   // 路由器+客户端
    REPEATER: 4,        // 中继
    TRACKER: 5,         // 追踪器
    SENSOR: 6,          // 传感器
    TAK: 7,             // TAK
    CLIENT_HIDDEN: 8,   // 隐藏客户端
    LOST_AND_FOUND: 9,  // 寻物
    TAK_TRACKER: 10,    // TAK 追踪器
    ROUTER_LATE: 11,    // 延迟路由
    CLIENT_BASE: 12,    // 基地客户端
};

/** 硬件型号 HardwareModel（owner.hw_model）。完整枚举见
 *  node_modules/@meshtastic/protobufs 或 GitHub meshtastic/protobufs 的 mesh.proto */
const HW_MODEL = {
    UNSET: 0,
    TLORA_V2: 1,
    TLORA_V2_1_1P6: 2,
    TLORA_V1: 3,
    TBEAM: 4,
    HELTEC_V2_0: 5,
    TBEAM_V0_7: 6,
    NANO_G1: 7,
    TLORA_V2_1_1P8: 8,
    TLORA_V1_1P3: 9,
    RAK4631: 10,
    HELTEC_V2_1: 11,
    HELTEC_V1: 12,
    LILYGO_TBEAM_S3_CORE: 13,
    RAK11200: 14,
    NANO_G1_EXPLORER: 15,
    NANO_G2_ULTRA: 16,
    LORA_TYPE: 17,
    WIPHONE: 18,
    WIO_WM1110: 19,
    RAK2560: 20,
    HELTEC_HRU_3601: 21,
    // 22、23、24 为特定型号保留，若需请查 mesh.proto 中的 HardwareModel
    STATION_G1: 25,
    RAK11310: 26,
    SENSELORA_RP2040: 27,
    SENSELORA_S3: 28,
    CANARYONE: 29,
    RP2040_LORA: 30,
    STATION_G2: 31,
    LORA_RELAY_V1: 32,
    NRF52840_PCA10059: 33,
    DENEYAP: 34,
    T_ECHO: 35,
    T_ECHO_LITE: 36,
    HELTEC_V3: 37,
    HELTEC_WSL_V3: 38,
    BETAFPV_2400_TX: 39,
    BETAFPV_900_NANO_TX: 40,
    RPI_PICO: 41,
    HELTEC_WIRELESS_TRACKER: 42,
    HELTEC_WIRELESS_PAPER: 43,
    T_DECK: 44,
    T_DECK_PRO: 45,
    T_DECK_MAX: 46,
    // PORTDUINO / 其他新增型号见 protobufs 完整列表
    PORTDUINO: 37, // 注意：历史上 PORTDUINO 在部分版本以别名复用，实际使用请以 protobufs 中
    // 的枚举名为准；若你的库版本中 PORTDUINO 不是 37，请从 protobufs 查实际数值。
};

/** 调制预设 ModemPreset（config.lora.modem_preset） */
const MODEM_PRESET = {
    LONG_FAST: 0,       // 默认，最远/较慢
    LONG_SLOW: 1,
    VERY_LONG_SLOW: 2,
    MEDIUM_SLOW: 3,
    MEDIUM_FAST: 4,
    SHORT_SLOW: 5,
    SHORT_FAST: 6,
    LONG_MODERATE: 7,
    SHORT_TURBO: 8,
};

/** LoRa 区域 RegionCode（config.lora.region）。
 *  regionTopic 必须与 region 配套：region=4 ↔ regionTopic="CN" 等。 */
const REGION = {
    UNSET: 0,
    US: 1,
    EU_433: 2,
    EU_868: 3,
    CN: 4,
    JP: 5,
    ANZ: 6,
    KR: 7,
    TW: 8,
    RU: 9,
    IN: 10,
    NZ_865: 11,
    TH: 12,
    LORA_24: 13,
    UA_433: 14,
    UA_868: 15,
    MY_433: 16,
    MY_919: 17,
    SG_923: 18,
    PH_433: 19,
    PH_868: 20,
    PH_915: 21,
    ANZ_433: 22,
    KZ_433: 23,
    KZ_863: 24,
    NP_865: 25,
    BR_902: 26,
};

// region → 主题区域字符串，供你手动核对 regionTopic 是否配套
const REGION_TOPIC_BY_REGION = {
    [REGION.UNSET]: "UNSET",
    [REGION.US]: "US",
    [REGION.EU_433]: "EU_433",
    [REGION.EU_868]: "EU_868",
    [REGION.CN]: "CN",
    [REGION.JP]: "JP",
    [REGION.ANZ]: "ANZ",
    [REGION.KR]: "KR",
    [REGION.TW]: "TW",
    [REGION.RU]: "RU",
    [REGION.IN]: "IN",
    [REGION.NZ_865]: "NZ_865",
    [REGION.TH]: "TH",
    [REGION.LORA_24]: "LORA_24",
    [REGION.UA_433]: "UA_433",
    [REGION.UA_868]: "UA_868",
    [REGION.MY_433]: "MY_433",
    [REGION.MY_919]: "MY_919",
    [REGION.SG_923]: "SG_923",
    [REGION.PH_433]: "PH_433",
    [REGION.PH_868]: "PH_868",
    [REGION.PH_915]: "PH_915",
    [REGION.ANZ_433]: "ANZ_433",
    [REGION.KZ_433]: "KZ_433",
    [REGION.KZ_863]: "KZ_863",
    [REGION.NP_865]: "NP_865",
    [REGION.BR_902]: "BR_902",
};

// =====================================================================
// 节点列表：每个节点必须写全下面 14 个字段，缺一个报错
//   nodeId, lat, lon, alt, longName, shortName,
//   role, hwModel, firmwareVersion,
//   region, regionTopic, modemPreset, positionPrecision, channelId
// =====================================================================
const NODES = [
  // 1号：基线
  { nodeId: "a0000001", lat: 39.9042, lon: 116.4074, alt: 50,  longName: "pian-01 Beijing",      shortName: "P01", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  // 2-4：只改 role
  { nodeId: "a0000002", lat: 31.2304, lon: 121.4737, alt: 50,  longName: "pian-02 Shanghai",     shortName: "P02", role: 2,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000003", lat: 23.1291, lon: 113.2644, alt: 50,  longName: "pian-03 Guangzhou",    shortName: "P03", role: 5,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000004", lat: 22.5431, lon: 114.0579, alt: 50,  longName: "pian-04 Shenzhen",     shortName: "P04", role: 12, hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  // 5-7：只改 hwModel
  { nodeId: "a0000005", lat: 30.5728, lon: 104.0668, alt: 50,  longName: "pian-05 Chengdu",      shortName: "P05", role: 0,  hwModel: 0,  firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000006", lat: 30.2741, lon: 120.1551, alt: 50,  longName: "pian-06 Hangzhou",     shortName: "P06", role: 0,  hwModel: 4,  firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000007", lat: 30.5928, lon: 114.3055, alt: 50,  longName: "pian-07 Wuhan",        shortName: "P07", role: 0,  hwModel: 43, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  // 8-9：只改 firmwareVersion
  { nodeId: "a0000008", lat: 34.3416, lon: 108.9398, alt: 50,  longName: "pian-08 Xi'an",        shortName: "P08", role: 0,  hwModel: 37, firmwareVersion: "2.7.15",     region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000009", lat: 32.0603, lon: 118.7969, alt: 50,  longName: "pian-09 Nanjing",      shortName: "P09", role: 0,  hwModel: 37, firmwareVersion: "pian-fw-09", region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  // 10-11：只改 modemPreset
  { nodeId: "a000000a", lat: 39.3434, lon: 117.3616, alt: 50,  longName: "pian-10 Tianjin",      shortName: "P10", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 1, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000000b", lat: 31.2989, lon: 120.5853, alt: 50,  longName: "pian-11 Suzhou",       shortName: "P11", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 8, positionPrecision: 13, channelId: "LongFast" },
  // 12-17：只改 positionPrecision，覆盖 10-16
  { nodeId: "a000000c", lat: 29.5630, lon: 106.5516, alt: 50,  longName: "pian-12 Chongqing",    shortName: "P12", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 10, channelId: "LongFast" },
  { nodeId: "a000000d", lat: 28.2282, lon: 112.9388, alt: 50,  longName: "pian-13 Changsha",     shortName: "P13", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 11, channelId: "LongFast" },
  { nodeId: "a000000e", lat: 36.0671, lon: 120.3826, alt: 50,  longName: "pian-14 Qingdao",      shortName: "P14", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 12, channelId: "LongFast" },
  { nodeId: "a000000f", lat: 34.7466, lon: 113.6254, alt: 50,  longName: "pian-15 Zhengzhou",    shortName: "P15", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 14, channelId: "LongFast" },
  { nodeId: "a0000010", lat: 29.8683, lon: 121.5440, alt: 50,  longName: "pian-16 Ningbo",       shortName: "P16", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 15, channelId: "LongFast" },
  { nodeId: "a0000011", lat: 23.0207, lon: 113.7518, alt: 50,  longName: "pian-17 Dongguan",     shortName: "P17", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 16, channelId: "LongFast" },
  // 18-20：只改 channelId
  { nodeId: "a0000012", lat: 41.8057, lon: 123.4315, alt: 50,  longName: "pian-18 Shenyang",     shortName: "P18", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongModerate" },
  { nodeId: "a0000013", lat: 38.9140, lon: 121.6147, alt: 50,  longName: "pian-19 Dalian",       shortName: "P19", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "MediumFast" },
  { nodeId: "a0000014", lat: 24.4798, lon: 118.0894, alt: 50,  longName: "pian-20 Xiamen",       shortName: "P20", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "ShortFast" },
  // 21-22：只改 alt
  { nodeId: "a0000015", lat: 26.0745, lon: 119.2965, alt: 500, longName: "pian-21 Fuzhou",       shortName: "P21", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000016", lat: 36.6512, lon: 117.1201, alt: 10,  longName: "pian-22 Jinan",        shortName: "P22", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  // 23-30：组合变量
  { nodeId: "a0000017", lat: 25.0389, lon: 102.7183, alt: 200, longName: "pian-23 Kunming",      shortName: "P23", role: 6,  hwModel: 10, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000018", lat: 45.8038, lon: 126.5349, alt: 210, longName: "pian-24 Harbin",       shortName: "P24", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 4, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a0000019", lat: 43.8171, lon: 125.3235, alt: 220, longName: "pian-25 Changchun",    shortName: "P25", role: 3,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001a", lat: 38.0428, lon: 114.5149, alt: 230, longName: "pian-26 Shijiazhuang", shortName: "P26", role: 0,  hwModel: 35, firmwareVersion: "2.5.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001b", lat: 37.8706, lon: 112.5489, alt: 240, longName: "pian-27 Taiyuan",      shortName: "P27", role: 11, hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 2, positionPrecision: 13, channelId: "LongFast" },
  { nodeId: "a000001c", lat: 28.6820, lon: 115.8579, alt: 260, longName: "pian-28 Nanchang",     shortName: "P28", role: 0,  hwModel: 37, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 12, channelId: "LongFast" },
  { nodeId: "a000001d", lat: 26.6470, lon: 106.6302, alt: 270, longName: "pian-29 Guiyang",      shortName: "P29", role: 0,  hwModel: 37, firmwareVersion: "pian-fw-29", region: 3, regionTopic: "EU_868", modemPreset: 0, positionPrecision: 13, channelId: "MediumSlow" },
  { nodeId: "a000001e", lat: 22.8170, lon: 108.3665, alt: 280, longName: "pian-30 Nanning",      shortName: "P30", role: 8,  hwModel: 44, firmwareVersion: "2.8.0",      region: 3, regionTopic: "EU_868", modemPreset: 6, positionPrecision: 15, channelId: "ShortSlow" },
];

// =====================================================================
// 必填字段清单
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
    // region 与 regionTopic 必须配套
    const expected = REGION_TOPIC_BY_REGION[node.region];
    if (expected && expected !== node.regionTopic) {
        throw new Error(
            `region(${node.region}) requires regionTopic "${expected}", got "${node.regionTopic}"`
        );
    }
}

function buildEnvelope(node) {
    validateNode(node);

    const nodeHex = String(node.nodeId).replace(/^!/, "");
    const nodeIdInt = parseInt(nodeHex, 16);
    if (Number.isNaN(nodeIdInt)) throw new Error(`Invalid nodeId: ${node.nodeId}`);

    const lat = Number(node.lat);
    const lon = Number(node.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new Error(`Invalid lat/lon for node ${nodeHex}`);
    }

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

    const mapReportBytes = toBinary(Mqtt.MapReportSchema, mapReport);

    // MeshPacket 的 decoded / encrypted 是一个 oneof。在 @bufbuild/protobuf v2 里
    // 只能写成 payloadVariant: { case, value }；写成 decoded: {...} 会被静默丢弃
    // （不抛错、不告警），最终编码出来的 MeshPacket 里只有 from/to，没有 MapReport 载荷。
    const meshPacket = create(Mesh.MeshPacketSchema, {
        from: nodeIdInt,
        to: 0xffffffff,
        payloadVariant: {
            case: "decoded",
            value: create(Mesh.DataSchema, {
                portnum: 73, // PortNum.MAP_REPORT_APP
                payload: mapReportBytes,
            }),
        },
    });

    const envelope = create(Mqtt.ServiceEnvelopeSchema, {
        packet: meshPacket,
        channelId: node.channelId,
        gatewayId: `!${nodeHex}`,
    });

    const envelopeBytes = toBinary(Mqtt.ServiceEnvelopeSchema, envelope);

    // 编码自检：解码回来必须真的带 MAP_REPORT 载荷，避免 oneof 再次被静默丢弃
    const check = fromBinary(Mqtt.ServiceEnvelopeSchema, envelopeBytes);
    const variant = check.packet && check.packet.payloadVariant;
    if (
        !variant ||
        variant.case !== "decoded" ||
        variant.value.portnum !== 73 ||
        variant.value.payload.length === 0
    ) {
        throw new Error(`Envelope self-check failed for !${nodeHex}: payload variant missing`);
    }

    const topic = `msh/${node.regionTopic}/2/map/`;
    return { nodeHex, topic, envelopeBytes, node };
}

// =====================================================================
// MQTT 发布
// =====================================================================
const client = mqtt.connect("mqtts://mqtt.meshtastic.org:8883", {
    username: "meshdev",
    password: "large4cats",
    connectTimeout: 15000,
    reconnectPeriod: 0,
});

function publishOne(topic, payload) {
    return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 0 }, (err) => (err ? reject(err) : resolve()));
    });
}

client.on("connect", async () => {
    console.log(`Connected. Publishing ${NODES.length} node(s)...`);
    let ok = 0, fail = 0;

    for (const node of NODES) {
        try {
            const { nodeHex, topic, envelopeBytes } = buildEnvelope(node);
            await publishOne(topic, Buffer.from(envelopeBytes));
            console.log(
                `  [OK] !${nodeHex} (${node.shortName}/${node.longName}, role=${node.role}, hw=${node.hwModel}) -> ${topic}`
            );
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