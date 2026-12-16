(function(root){
'use strict';
const SYSTEM_VERSION = 'v291';
const FALLBACK_CLOUD_API_URL =
'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';
const DEFAULT_MQTT_BROKERS = Object.freeze([
'wss://mqtt.eclipseprojects.io:443/mqtt',
'wss://broker.emqx.io:8084/mqtt',
'wss://broker.hivemq.com:8884/mqtt'
]);
const LAST_OK_MQTT_STORAGE_KEY = 'pea_last_ok_mqtt_broker_v1';
const PRIVATE_MQTT_STORAGE_KEY = 'elec_private_mqtt_config_v1';
function isValidMqttBrokerUrl(rawUrl){
const s = String(rawUrl || '').trim();
if(!s || s.length > 260)return false;
return /^wss?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[^\s]*)?$/i.test(s);
}
function getPrivateMqttConfig(){
try{
const raw = root.localStorage?root.localStorage.getItem(PRIVATE_MQTT_STORAGE_KEY):'';
if(!raw)return{enabled:false,brokerUrl:'',username:'',password:'',allowPublicFallback:true};
const parsed = JSON.parse(raw);
if(!parsed || typeof parsed !== 'object'){
return{enabled:false,brokerUrl:'',username:'',password:'',allowPublicFallback:true};
}
const brokerUrl = String(parsed.brokerUrl || '').trim();
return{
enabled:Boolean(parsed.enabled)&& isValidMqttBrokerUrl(brokerUrl),
brokerUrl:isValidMqttBrokerUrl(brokerUrl)?brokerUrl:'',
username:String(parsed.username || '').trim(),
password:String(parsed.password || ''),
allowPublicFallback:parsed.allowPublicFallback !== false
};
}catch(e){
return{enabled:false,brokerUrl:'',username:'',password:'',allowPublicFallback:true};
}
}
function savePrivateMqttConfig(nextCfg){
const cfg = nextCfg && typeof nextCfg === 'object'?nextCfg:{};
const cleanUrl = String(cfg.brokerUrl || '').trim();
const normalized ={
enabled:Boolean(cfg.enabled)&& isValidMqttBrokerUrl(cleanUrl),
brokerUrl:isValidMqttBrokerUrl(cleanUrl)?cleanUrl:'',
username:String(cfg.username || '').trim(),
password:String(cfg.password || ''),
allowPublicFallback:cfg.allowPublicFallback !== false,
updatedAt:new Date().toISOString()
};
try{
if(root.localStorage){
root.localStorage.setItem(PRIVATE_MQTT_STORAGE_KEY,JSON.stringify(normalized));
}
}catch(e){}
return normalized;
}
function getPreferredMqttBrokers(){
const priv = getPrivateMqttConfig();
let fallbacks = Array.from(DEFAULT_MQTT_BROKERS);
try{
const remembered = String(
(root.sessionStorage && root.sessionStorage.getItem(LAST_OK_MQTT_STORAGE_KEY))|| ''
).trim();
if(remembered && fallbacks.includes(remembered)){
fallbacks =[remembered,...fallbacks.filter((u)=> u !== remembered)];
}
}catch(e){}
if(priv.enabled && priv.brokerUrl){
if(!priv.allowPublicFallback)return[priv.brokerUrl];
return[priv.brokerUrl,...fallbacks.filter((u)=> u !== priv.brokerUrl)];
}
return fallbacks;
}
function getMqttConnectOptions(brokerUrl,baseOptions){
const opts = Object.assign({},baseOptions ||{});
const cleanTarget = String(brokerUrl || '').trim();
const priv = getPrivateMqttConfig();
if(priv.enabled && priv.brokerUrl && cleanTarget === priv.brokerUrl){
if(priv.username)opts.username = priv.username;
else delete opts.username;
if(priv.password)opts.password = priv.password;
else delete opts.password;
}else{
delete opts.username;
delete opts.password;
}
return opts;
}
function rememberWorkingMqttBroker(brokerUrl){
const clean = String(brokerUrl || '').trim();
if(!clean)return;
const priv = getPrivateMqttConfig();
const isKnown = DEFAULT_MQTT_BROKERS.includes(clean)||(priv.enabled && clean === priv.brokerUrl);
if(!isKnown)return;
try{
if(root.sessionStorage){
root.sessionStorage.setItem(LAST_OK_MQTT_STORAGE_KEY,clean);
}
}catch(e){}
}
root.PEA_FALLBACK_CLOUD_API_URL = FALLBACK_CLOUD_API_URL;
root.PEA_SMART_GRID_CONFIG = Object.freeze({
version:SYSTEM_VERSION,
fallbackCloudApiUrl:FALLBACK_CLOUD_API_URL,
defaultMqttBrokers:DEFAULT_MQTT_BROKERS,
privateMqttStorageKey:PRIVATE_MQTT_STORAGE_KEY,
isValidMqttBrokerUrl,
getPrivateMqttConfig,
savePrivateMqttConfig,
getPreferredMqttBrokers,
getMqttConnectOptions,
rememberWorkingMqttBroker
});
})(typeof window !== 'undefined'?window:globalThis);
