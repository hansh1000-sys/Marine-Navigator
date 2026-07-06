import * as SQLite from "expo-sqlite";
import React, { forwardRef, useImperativeHandle, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { Waypoint, TrackPoint } from "@/context/NavigationContext";
import { LEAFLET_CSS, LEAFLET_JS } from "./leafletBundle";

interface MapMessage {
  type: string;
  z?: number;
  x?: number;
  y?: number;
  id?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
  name?: string;
}

interface Props {
  db: SQLite.SQLiteDatabase | null;
  waypoints: Waypoint[];
  track: TrackPoint[];
  currentLat?: number;
  currentLng?: number;
  darkMode?: boolean;
  onWaypointClick?: (id: string, name: string) => void;
  onMapReady?: () => void;
  onMapMove?: (lat: number, lng: number, zoom: number) => void;
  onLongPress?: (lat: number, lng: number) => void;
}

export interface MapWebViewRef {
  centerOnLocation: () => void;
  gotoWaypoint: (lat: number, lng: number) => void;
  sendInit: (minZoom: number, maxZoom: number, centerLat: number, centerLng: number, zoom: number) => void;
  updateWaypoints: (wps: Waypoint[]) => void;
  updateTrack: (pts: TrackPoint[]) => void;
  updateLocation: (lat: number, lng: number, heading?: number) => void;
  updateDestination: (lat: number | null, lng: number | null) => void;
  inject: (code: string) => void;
}

function arrayBufferToBase64(buffer: Uint8Array): string {
  let binary = "";
  const len = buffer.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(buffer[i]);
  return btoa(binary);
}

const LEAFLET_HTML = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/>
<style>${LEAFLET_CSS}</style>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body,#map{width:100%;height:100%}
#map{background:#0B1F3A}
.leaflet-container{background:#0B1F3A}
.wp-label{
  background:rgba(11,31,58,0.85);
  color:#00D4AA;
  border:1.5px solid #00D4AA;
  border-radius:6px;
  padding:2px 6px;
  font-size:11px;
  font-weight:600;
  white-space:nowrap;
  pointer-events:none;
}
</style>
</head><body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
var pending={};
var tileLayer=null;
var wpLayer=null;
var trackLayer=null;
var hdgLayer=null;
var destLayer=null;
var userMarker=null;
var longPressTimer=null;
var map=L.map('map',{center:[27.4,49.9],zoom:10,zoomControl:false,attributionControl:false});
trackLayer=L.layerGroup().addTo(map);
wpLayer=L.layerGroup().addTo(map);
destLayer=L.layerGroup().addTo(map);
hdgLayer=L.layerGroup().addTo(map);

var MBLayer=L.TileLayer.extend({
  createTile:function(coords,done){
    var img=document.createElement('img');
    img.style.opacity='0';
    var id=coords.z+'_'+coords.x+'_'+coords.y;
    pending[id]={img:img,done:done};
    send({type:'TILE_REQUEST',z:coords.z,x:coords.x,y:coords.y,id:id});
    return img;
  }
});

function send(d){
  try{if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(d));}catch(e){}
}
function pointAhead(lat,lng,hdgDeg,distKm){
  var R=6371;var d=distKm/R;var b=hdgDeg*Math.PI/180;
  var lat1=lat*Math.PI/180;var lng1=lng*Math.PI/180;
  var lat2=Math.asin(Math.sin(lat1)*Math.cos(d)+Math.cos(lat1)*Math.sin(d)*Math.cos(b));
  var lng2=lng1+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(lat1),Math.cos(d)-Math.sin(lat1)*Math.sin(lat2));
  return[lat2*180/Math.PI,lng2*180/Math.PI];
}

function handleMsg(raw){
  var msg;
  try{msg=JSON.parse(raw);}catch(e){return;}

  if(msg.type==='TILE_RESPONSE'){
    var p=pending[msg.id];
    if(p){
      if(msg.data){p.img.src=msg.data;p.img.style.opacity='1';p.done(null,p.img);}
      else{p.img.style.display='none';p.done(null,p.img);}
      delete pending[msg.id];
    }
  }
  else if(msg.type==='INIT_MAP'){
    if(tileLayer)map.removeLayer(tileLayer);
    var nativeMax=msg.maxZoom||14;
    tileLayer=new MBLayer('',{minZoom:msg.minZoom||0,maxZoom:18,maxNativeZoom:nativeMax,tileSize:256,noWrap:true});
    tileLayer.addTo(map);
    if(msg.lat&&msg.lng)map.setView([msg.lat,msg.lng],msg.zoom||10);
  }
  else if(msg.type==='UPDATE_LOCATION'){
    var ll=[msg.lat,msg.lng];
    var hdg=msg.heading!=null?msg.heading:0;
    var arrowSvg='<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="17" fill="rgba(229,57,53,0.15)"/><polygon points="18,2 6,31 18,24 30,31" fill="#E53935" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="18" cy="18" r="4" fill="#fff" opacity="0.9"/></svg>';
    var iconHtml='<div style="transform:rotate('+hdg+'deg);transform-origin:18px 18px;width:36px;height:36px">'+arrowSvg+'</div>';
    if(!userMarker){
      userMarker=L.marker(ll,{icon:L.divIcon({html:iconHtml,iconSize:[36,36],iconAnchor:[18,18],className:''}),zIndexOffset:1000}).addTo(map);
    }else{
      userMarker.setLatLng(ll);
      userMarker.setIcon(L.divIcon({html:iconHtml,iconSize:[36,36],iconAnchor:[18,18],className:''}));
    }
    hdgLayer.clearLayers();
    var ahead=pointAhead(msg.lat,msg.lng,hdg,5);
    L.polyline([[msg.lat,msg.lng],ahead],{color:'#E53935',weight:2,opacity:0.6,dashArray:'10,7'}).addTo(hdgLayer);
  }
  else if(msg.type==='CENTER'){
    if(msg.lat&&msg.lng)map.setView([msg.lat,msg.lng],map.getZoom());
  }
  else if(msg.type==='GOTO'){
    map.setView([msg.lat,msg.lng],14);
  }
  else if(msg.type==='WAYPOINTS'){
    wpLayer.clearLayers();
    (msg.data||[]).forEach(function(wp,idx){
      var label=wp.icon?wp.icon:(idx+1).toString();
      var isEmoji=wp.icon&&wp.icon.length>0;
      var iconDiv=isEmoji
        ?'<div style="font-size:22px;line-height:1;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.7))">'+(wp.icon)+'</div>'
        :'<div style="min-width:22px;height:22px;background:#00D4AA;border:2.5px solid #fff;border-radius:50%;box-shadow:0 0 8px rgba(0,212,170,0.9);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#0B1F3A;font-family:sans-serif">'+label+'</div>';
      var nameDiv='<div style="background:rgba(11,31,58,0.9);color:#00D4AA;border:1px solid rgba(0,212,170,0.4);border-radius:5px;padding:2px 6px;font-size:10px;font-weight:700;white-space:nowrap;margin-top:3px;max-width:100px;overflow:hidden;text-overflow:ellipsis;font-family:sans-serif;pointer-events:none">'+wp.name+'</div>';
      var html='<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto">'+iconDiv+nameDiv+'</div>';
      var sz=[100,46];
      var anc=[50,isEmoji?13:11];
      var ic=L.divIcon({html:html,iconSize:sz,iconAnchor:anc,className:''});
      var m=L.marker([wp.latitude,wp.longitude],{icon:ic,zIndexOffset:500});
      m.on('click',function(){send({type:'WP_CLICK',id:wp.id,name:wp.name});});
      wpLayer.addLayer(m);
    });
  }
  else if(msg.type==='TRACK'){
    trackLayer.clearLayers();
    var pts=msg.data||[];
    if(pts.length>1){
      L.polyline(
        pts.map(function(p){return[p.latitude,p.longitude];}),
        {color:'#111111',weight:7,opacity:0.95,lineJoin:'round',lineCap:'round'}
      ).addTo(trackLayer);
    }
  }
  else if(msg.type==='DESTINATION'){
    destLayer.clearLayers();
    if(msg.lat!=null&&msg.lng!=null&&userMarker){
      var dloc=userMarker.getLatLng();
      L.polyline([[dloc.lat,dloc.lng],[msg.lat,msg.lng]],{color:'#FFD700',weight:3.5,opacity:0.95,dashArray:'14,8'}).addTo(destLayer);
      var di=L.divIcon({html:'<div style="width:18px;height:18px;background:#FFD700;border:3px solid #fff;border-radius:50%;box-shadow:0 0 10px rgba(255,215,0,0.9)"></div>',iconSize:[18,18],iconAnchor:[9,9],className:''});
      L.marker([msg.lat,msg.lng],{icon:di,zIndexOffset:800}).addTo(destLayer);
    }else{
      destLayer.clearLayers();
    }
  }
  else if(msg.type==='THEME'){
    document.body.style.background=msg.bg;
    document.getElementById('map').style.background=msg.bg;
  }
}

document.addEventListener('message',function(e){handleMsg(e.data);});
window.addEventListener('message',function(e){handleMsg(e.data);});

map.on('moveend',function(){
  var c=map.getCenter();
  send({type:'MOVED',lat:c.lat,lng:c.lng,zoom:map.getZoom()});
});
map.on('move',function(){
  var c=map.getCenter();
  send({type:'MOVING',lat:c.lat,lng:c.lng,zoom:map.getZoom()});
});

map.on('contextmenu',function(e){
  L.DomEvent.preventDefault(e);
  send({type:'LONG_PRESS',lat:e.latlng.lat,lng:e.latlng.lng});
});

map.getContainer().addEventListener('touchstart',function(e){
  if(e.touches.length!==1)return;
  var touch=e.touches[0];
  var startX=touch.clientX,startY=touch.clientY;
  longPressTimer=setTimeout(function(){
    var pt=map.containerPointToLatLng(L.point(startX,startY));
    send({type:'LONG_PRESS',lat:pt.lat,lng:pt.lng});
  },650);
},{passive:true});
map.getContainer().addEventListener('touchmove',function(){
  if(longPressTimer){clearTimeout(longPressTimer);longPressTimer=null;}
},{passive:true});
map.getContainer().addEventListener('touchend',function(){
  if(longPressTimer){clearTimeout(longPressTimer);longPressTimer=null;}
},{passive:true});

setTimeout(function(){
  var c=map.getCenter();
  send({type:'READY'});
  send({type:'MOVED',lat:c.lat,lng:c.lng,zoom:map.getZoom()});
},300);
</script>
</body></html>`;

const MapWebView = forwardRef<MapWebViewRef, Props>(
  ({ db, waypoints, track, currentLat, currentLng, darkMode, onWaypointClick, onMapReady, onMapMove, onLongPress }, ref) => {
    const webViewRef = useRef<WebView>(null);

    function inject(code: string) {
      webViewRef.current?.injectJavaScript(code + ";true;");
    }

    function sendMsg(obj: object) {
      const json = JSON.stringify(obj).replace(/'/g, "\\'");
      inject(`handleMsg('${json}')`);
    }

    useImperativeHandle(ref, () => ({
      inject,
      centerOnLocation() {
        if (currentLat != null && currentLng != null)
          sendMsg({ type: "CENTER", lat: currentLat, lng: currentLng });
      },
      gotoWaypoint(lat: number, lng: number) {
        sendMsg({ type: "GOTO", lat, lng });
      },
      sendInit(minZoom: number, maxZoom: number, lat: number, lng: number, zoom: number) {
        sendMsg({ type: "INIT_MAP", minZoom, maxZoom, lat, lng, zoom });
      },
      updateWaypoints(wps: Waypoint[]) {
        sendMsg({ type: "WAYPOINTS", data: wps });
      },
      updateTrack(pts: TrackPoint[]) {
        sendMsg({ type: "TRACK", data: pts });
      },
      updateLocation(lat: number, lng: number, heading?: number) {
        sendMsg({ type: "UPDATE_LOCATION", lat, lng, heading: heading ?? 0 });
      },
      updateDestination(lat: number | null, lng: number | null) {
        sendMsg({ type: "DESTINATION", lat, lng });
      },
    }));

    async function handleTileRequest(z: number, x: number, y: number, id: string) {
      if (!db) {
        inject(`handleMsg('${JSON.stringify({ type: "TILE_RESPONSE", id, data: null }).replace(/'/g, "\\'")}')`);
        return;
      }
      try {
        const tmsY = (1 << z) - 1 - y;
        const row = await db.getFirstAsync<{ tile_data: any }>(
          "SELECT tile_data FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=?",
          [z, x, tmsY]
        );
        if (row?.tile_data) {
          let base64 = "";
          const d = row.tile_data;
          if (typeof d === "string") base64 = d;
          else { const buf = d instanceof Uint8Array ? d : new Uint8Array(d as ArrayBuffer); base64 = arrayBufferToBase64(buf); }
          const dataUrl = "data:image/png;base64," + base64;
          inject(`handleMsg('${JSON.stringify({ type: "TILE_RESPONSE", id, data: dataUrl }).replace(/'/g, "\\'")}')`);
        } else {
          inject(`handleMsg('${JSON.stringify({ type: "TILE_RESPONSE", id, data: null }).replace(/'/g, "\\'")}')`);
        }
      } catch {
        inject(`handleMsg('${JSON.stringify({ type: "TILE_RESPONSE", id, data: null }).replace(/'/g, "\\'")}')`);
      }
    }

    function handleMessage(event: any) {
      try {
        const msg: MapMessage = JSON.parse(event.nativeEvent.data);
        if (msg.type === "TILE_REQUEST" && msg.z != null && msg.x != null && msg.y != null && msg.id) {
          handleTileRequest(msg.z, msg.x, msg.y, msg.id);
        } else if (msg.type === "WP_CLICK" && msg.id && msg.name) {
          onWaypointClick?.(msg.id, msg.name);
        } else if (msg.type === "LONG_PRESS" && msg.lat != null && msg.lng != null) {
          onLongPress?.(msg.lat, msg.lng);
        } else if ((msg.type === "MOVED" || msg.type === "MOVING") && msg.lat != null && msg.lng != null) {
          onMapMove?.(msg.lat, msg.lng, msg.zoom ?? 10);
        } else if (msg.type === "READY") {
          onMapReady?.();
          if (currentLat != null && currentLng != null)
            sendMsg({ type: "UPDATE_LOCATION", lat: currentLat, lng: currentLng, heading: 0 });
          sendMsg({ type: "WAYPOINTS", data: waypoints });
          sendMsg({ type: "TRACK", data: track });
          if (darkMode) sendMsg({ type: "THEME", bg: "#0D0000" });
        }
      } catch {}
    }

    return (
      <View style={styles.container}>
        <WebView
          ref={webViewRef}
          source={{ html: LEAFLET_HTML }}
          style={styles.webview}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={["*"]}
          mixedContentMode="always"
          allowFileAccess={true}
          allowFileAccessFromFileURLs={true}
          allowUniversalAccessFromFileURLs={true}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          cacheEnabled={true}
        />
      </View>
    );
  }
);

MapWebView.displayName = "MapWebView";
export default MapWebView;

const styles = StyleSheet.create({
  container: { flex: 1 },
  webview: { flex: 1, backgroundColor: "#0B1F3A" },
});
