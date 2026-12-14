// ============================================================================
// ⚙️ PEA SMART GRID — CENTRALIZED SYSTEM CONFIGURATION (pea-config.js v279)
// รวมศูนย์ลิงก์ Master Google Apps Script (/exec), เวอร์ชันระบบ และลำดับ MQTT Broker
// (พอร์ต 443 เป็นตัวหลัก + จดจำ Broker ล่าสุดที่ต่อติด เพื่อทะลุไฟร์วอลล์องค์กรใน 0.2 วินาที)
// ============================================================================
(function (root) {
    'use strict';

    const SYSTEM_VERSION = 'v279';
    const FALLBACK_CLOUD_API_URL =
        'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';

    // เรียงพอร์ตมาตรฐาน HTTPS/WSS (:443) ขึ้นก่อน เพื่อไม่ติดไฟร์วอลล์ Wi-Fi สำนักงาน (ไม่เสียเวลารอ Timeout 12 วินาที)
    const DEFAULT_MQTT_BROKERS = Object.freeze([
        'wss://mqtt.eclipseprojects.io:443/mqtt',
        'wss://broker.emqx.io:8084/mqtt',
        'wss://broker.hivemq.com:8884/mqtt'
    ]);

    const LAST_OK_MQTT_STORAGE_KEY = 'pea_last_ok_mqtt_broker_v1';

    function getPreferredMqttBrokers() {
        const base = Array.from(DEFAULT_MQTT_BROKERS);
        try {
            const remembered = String(
                (root.sessionStorage && root.sessionStorage.getItem(LAST_OK_MQTT_STORAGE_KEY)) || ''
            ).trim();
            if (remembered && base.includes(remembered)) {
                return [remembered, ...base.filter((u) => u !== remembered)];
            }
        } catch (e) {}
        return base;
    }

    function rememberWorkingMqttBroker(brokerUrl) {
        const clean = String(brokerUrl || '').trim();
        if (!clean || !DEFAULT_MQTT_BROKERS.includes(clean)) return;
        try {
            if (root.sessionStorage) {
                root.sessionStorage.setItem(LAST_OK_MQTT_STORAGE_KEY, clean);
            }
        } catch (e) {}
    }

    root.PEA_FALLBACK_CLOUD_API_URL = FALLBACK_CLOUD_API_URL;
    root.PEA_SMART_GRID_CONFIG = Object.freeze({
        version: SYSTEM_VERSION,
        fallbackCloudApiUrl: FALLBACK_CLOUD_API_URL,
        defaultMqttBrokers: DEFAULT_MQTT_BROKERS,
        getPreferredMqttBrokers,
        rememberWorkingMqttBroker
    });
})(typeof window !== 'undefined' ? window : globalThis);
