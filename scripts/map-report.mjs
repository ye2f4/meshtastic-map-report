import { create, toBinary } from "@bufbuild/protobuf";
import { Mqtt } from "@meshtastic/protobufs";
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
    {
        nodeId: "55667788",
        lat: 34.3416,
        lon: 108.9398,
        alt: 400,
        longName: "Xi'an Node",
        shortName: "XAN",
        role: 2,                    // 2 = ROUTER
        hwModel: 0,                // 37 = HELTEC_V3
        firmwareVersion: "2.8.0",
        region: 4,                  // 4 = CN
        regionTopic: "CN",
        modemPreset: 0,             // 0 = LONG_FAST
        positionPrecision: 15,
        channelId: "LongFast",
    },
    {
        nodeId: "55667798",
        lat: 39.9042,
        lon: 116.4074,
        alt: 50,
        longName: "Beijing Node",
        shortName: "BJN",
        role: 2,                    // 2 = ROUTER
        hwModel: 37,                // 37 = HELTEC_V3
        firmwareVersion: "2.8.0",
        region: 4,                  // 4 = CN
        regionTopic: "CN",
        modemPreset: 0,             // 0 = LONG_FAST
        positionPrecision: 15,
        channelId: "LongFast",
    },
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

    const meshPacket = {
        from: nodeIdInt,
        to: 0xffffffff,
        decoded: { portnum: 73, payload: mapReportBytes }, // 73 = MAP_REPORT_APP
    };

    const envelope = create(Mqtt.ServiceEnvelopeSchema, {
        packet: meshPacket,
        channelId: node.channelId,
        gatewayId: `!${nodeHex}`,
    });

    const envelopeBytes = toBinary(Mqtt.ServiceEnvelopeSchema, envelope);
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