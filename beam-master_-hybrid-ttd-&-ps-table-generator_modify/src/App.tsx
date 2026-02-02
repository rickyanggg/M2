
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { 
  Antenna, 
  Table as TableIcon, 
  Download, 
  Upload, 
  Cpu, 
  Activity, 
  Trash2, 
  Plus, 
  Layers, 
  Zap, 
  X, 
  BookOpen, 
  FileSpreadsheet,
  Boxes,
  LayoutGrid,
  RefreshCw,
  FileCode,
  Maximize,
  Minimize,
  Box,
  RotateCw,
  Navigation2
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { 
  ICType, 
  ICConfig, 
  ArrayConfig, 
  ScanRange, 
  CalibrationMap, 
  BeamTableRow, 
  BeamMode,
  MappingOrder,
  PortMappingMap,
  CoordinateSystem
} from './types';
import { calculateBeamTable, parseCalibrationFile, parseMappingFile, getArrayFactorGain } from './services/physics';

const CHART_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', 
  '#8b5cf6', '#ec4899', '#06b6d4', '#f97316',
  '#6366f1', '#14b8a6', '#f43f5e', '#a855f7'
];

const INITIAL_ARRAY: ArrayConfig = {
  frequencyGHz: 19.825,
  nx: 16,
  ny: 2,
  dx_mm: 7.68,
  dy_mm: 36.43,
  mode: 'HYBRID',
  topology: {
    elementsPerChip: 4,
    mappingOrder: 'ROW_MAJOR'
  }
};

const INITIAL_SCAN: ScanRange = {
  system: 'AZ_EL',
  azStart: 0.0,
  azEnd: 10.0,
  azStep: 1.0,
  elStart: 37.0,
  elEnd: 40.0,
  elStep: 1.0
};

const INITIAL_ICS: ICConfig[] = [
  { id: '1', name: "TTD_IC", type: "TTD", lsb: 0.865, max: 54.5, bits: 6, offset: 0, polarity: 'NORMAL' },
  { id: '2', name: "PS_IC", type: "PS", lsb: 360.0/64, max: 360.0, bits: 6, offset: 0, polarity: 'NORMAL' },
];

/** 座標定義圖示組件 **/
const CoordinateDiagram = ({ system }: { system: CoordinateSystem }) => (
  <div className="bg-slate-950/50 rounded-xl p-3 border border-slate-800/50 mt-2">
    <div className="flex items-center gap-2 mb-2 text-[8px] font-black uppercase text-slate-500 tracking-widest">
      <Navigation2 className="w-3 h-3 text-blue-500" />
      System: {system}
    </div>
    <div className="flex items-center justify-center py-2">
      <svg width="120" height="120" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="40" fill="none" stroke="#334155" strokeWidth="0.5" strokeDasharray="2 2" />
        <ellipse cx="50" cy="50" rx="40" ry="15" fill="none" stroke="#334155" strokeWidth="0.5" strokeDasharray="2 2" />
        
        {/* Z Axis (Boresight) */}
        <line x1="50" y1="50" x2="50" y2="10" stroke="#10b981" strokeWidth="1.5" markerEnd="url(#arrowhead-z)" />
        <text x="50" y="8" fill="#10b981" fontSize="6" fontWeight="bold" textAnchor="middle">Z (θ=0°)</text>
        
        {/* X Axis (Phi 0) */}
        <line x1="50" y1="50" x2="85" y2="70" stroke="#3b82f6" strokeWidth="1.5" markerEnd="url(#arrowhead-x)" />
        <text x="90" y="75" fill="#3b82f6" fontSize="6" fontWeight="bold">X (φ=0°)</text>
        
        {/* Y Axis (Phi 90) */}
        <line x1="50" y1="50" x2="15" y2="70" stroke="#ef4444" strokeWidth="1.5" markerEnd="url(#arrowhead-y)" />
        <text x="10" y="75" fill="#ef4444" fontSize="6" fontWeight="bold">Y (φ=90°)</text>
        
        {/* Theta Arc */}
        <path d="M 50 30 A 20 20 0 0 1 65 42" fill="none" stroke="#f59e0b" strokeWidth="1" />
        <text x="60" y="35" fill="#f59e0b" fontSize="8" fontWeight="bold">θ</text>
        
        {/* Phi Arc */}
        <path d="M 65 60 A 15 8 0 0 1 40 56" fill="none" stroke="#ec4899" strokeWidth="1" />
        <text x="45" y="65" fill="#ec4899" fontSize="8" fontWeight="bold">φ</text>

        <defs>
          <marker id="arrowhead-z" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><polygon points="0 0, 6 3, 0 6" fill="#10b981"/></marker>
          <marker id="arrowhead-x" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><polygon points="0 0, 6 3, 0 6" fill="#3b82f6"/></marker>
          <marker id="arrowhead-y" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><polygon points="0 0, 6 3, 0 6" fill="#ef4444"/></marker>
        </defs>
      </svg>
    </div>
    <div className="text-[7px] text-slate-500 text-center leading-tight">
      {system === 'AZ_EL' ? (
        <>Azimuth = φ <br/> Elevation = 90° - θ</>
      ) : (
        <>Polar = θ <br/> Azimuth = φ</>
      )}
    </div>
  </div>
);

/** 輔助：簡單的 Rainbow 色彩映射 **/
const getRainbowColor = (gain: number): THREE.Color => {
  const color = new THREE.Color();
  if (gain < 0.25) {
    color.setHSL(0.6, 1, 0.5); 
  } else if (gain < 0.5) {
    color.setHSL(0.4, 1, 0.5); 
  } else if (gain < 0.75) {
    color.setHSL(0.15, 1, 0.5);
  } else {
    color.setHSL(0, 1, 0.5); 
  }
  return color;
};

/** 輔助：創建文字 Sprite 標籤 **/
const createTextLabel = (text: string, color: string = "#ffffff", size: number = 0.1) => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Sprite();
  
  ctx.fillStyle = 'rgba(0, 0, 0, 0)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.font = 'bold 64px Inter';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 64, 64);
  
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(size, size, 1);
  return sprite;
};

/** 3D 視覺化組件：HFSS 風格陣列場型圖 **/
const BeamVisualizer3D = ({ config, targetTheta, targetPhi }: { config: ArrayConfig, targetTheta: number, targetPhi: number }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{ 
    scene: THREE.Scene, 
    camera: THREE.PerspectiveCamera, 
    renderer: THREE.WebGLRenderer, 
    patternMesh?: THREE.Mesh,
    arrayGroup?: THREE.Group,
    controls?: OrbitControls
  } | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);
    const camera = new THREE.PerspectiveCamera(40, mountRef.current.clientWidth / mountRef.current.clientHeight, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    
    renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight);
    mountRef.current.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;

    camera.position.set(4, -4, 4);
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(5, -5, 10);
    scene.add(directionalLight);

    const axes = new THREE.AxesHelper(2.5);
    scene.add(axes);
    
    // Axis Labels
    const zLabel = createTextLabel("Z", "#10b981", 0.3);
    zLabel.position.set(0, 0, 2.7);
    scene.add(zLabel);
    const xLabel = createTextLabel("X", "#3b82f6", 0.3);
    xLabel.position.set(2.7, 0, 0);
    scene.add(xLabel);
    const yLabel = createTextLabel("Y", "#ef4444", 0.3);
    yLabel.position.set(0, 2.7, 0);
    scene.add(yLabel);

    sceneRef.current = { scene, camera, renderer, controls };

    const animate = () => {
      requestAnimationFrame(animate);
      if (sceneRef.current) {
        sceneRef.current.controls?.update();
        sceneRef.current.renderer.render(sceneRef.current.scene, sceneRef.current.camera);
      }
    };
    animate();

    return () => {
      renderer.dispose();
      mountRef.current?.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    const { scene } = sceneRef.current;

    if (sceneRef.current.arrayGroup) scene.remove(sceneRef.current.arrayGroup);
    const arrayGroup = new THREE.Group();
    
    const arrayScaleFactor = 0.015; 
    const arrayWidth = config.nx * config.dx_mm * arrayScaleFactor;
    const arrayHeight = config.ny * config.dy_mm * arrayScaleFactor;
    
    const substrateGeom = new THREE.BoxGeometry(arrayWidth + 0.2, arrayHeight + 0.2, 0.04);
    const substrateMat = new THREE.MeshPhongMaterial({ color: 0x334155, transparent: true, opacity: 0.7 });
    const substrate = new THREE.Mesh(substrateGeom, substrateMat);
    substrate.position.z = -0.02;
    arrayGroup.add(substrate);

    const patchSize = Math.min(config.dx_mm, config.dy_mm) * arrayScaleFactor * 0.7;
    const patchGeom = new THREE.PlaneGeometry(patchSize, patchSize);
    const patchMat = new THREE.MeshPhongMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });

    for (let y = 0; y < config.ny; y++) {
      for (let x = 0; x < config.nx; x++) {
        const patch = new THREE.Mesh(patchGeom, patchMat);
        const posX = (x - (config.nx - 1) / 2) * config.dx_mm * arrayScaleFactor;
        const posY = (y - (config.ny - 1) / 2) * config.dy_mm * arrayScaleFactor;
        patch.position.set(posX, posY, 0.01);
        arrayGroup.add(patch);
      }
    }
    
    scene.add(arrayGroup);
    sceneRef.current.arrayGroup = arrayGroup;

    if (sceneRef.current.patternMesh) {
      scene.remove(sceneRef.current.patternMesh);
      sceneRef.current.patternMesh.geometry.dispose();
      (sceneRef.current.patternMesh.material as THREE.Material).dispose();
    }

    const C = 299792458.0;
    const f_hz = config.frequencyGHz * 1e9;
    const k = (2 * Math.PI * f_hz) / C;
    const theta_t_rad = (Math.PI / 180) * targetTheta;
    const phi_t_rad = (Math.PI / 180) * targetPhi;
    
    const betaX = -k * Math.sin(theta_t_rad) * Math.cos(phi_t_rad);
    const betaY = -k * Math.sin(theta_t_rad) * Math.sin(phi_t_rad);

    const segments = 80; 
    const geometry = new THREE.SphereGeometry(1, segments, segments);
    const positions = geometry.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    const patternScaleFactor = 4.0;

    const vertex = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i);
      const r_unit = vertex.length();
      const theta = Math.acos(vertex.z / r_unit);
      const phi = Math.atan2(vertex.y, vertex.x);

      const gain = getArrayFactorGain(theta, phi, config, betaX, betaY, k);
      
      const r_new = gain * patternScaleFactor; 
      vertex.normalize().multiplyScalar(r_new);
      positions.setXYZ(i, vertex.x, vertex.y, vertex.z);

      const c = getRainbowColor(gain);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    positions.needsUpdate = true;
    geometry.computeVertexNormals();

    const material = new THREE.MeshPhongMaterial({ 
      vertexColors: true, 
      side: THREE.DoubleSide, 
      shininess: 90,
      transparent: true,
      opacity: 0.85
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = 0.05;
    scene.add(mesh);
    sceneRef.current.patternMesh = mesh;
  }, [config, targetTheta, targetPhi]);

  return (
    <div className="w-full h-full relative group">
      <div ref={mountRef} className="w-full h-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-950" />
      <div className="absolute top-4 left-4 pointer-events-none space-y-1">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Active Patch Array Simulation</span>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [arrayConfig, setArrayConfig] = useState<ArrayConfig>(INITIAL_ARRAY);
  const [scanRange, setScanRange] = useState<ScanRange>(INITIAL_SCAN);
  const [ics, setIcs] = useState<ICConfig[]>(INITIAL_ICS);
  const [ttdCal, setTtdCal] = useState<CalibrationMap>({});
  const [psCal, setPsCal] = useState<CalibrationMap>({});
  const [isComputing, setIsComputing] = useState(false);
  const [previewData, setPreviewData] = useState<BeamTableRow[]>([]);
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedBeam, setSelectedBeam] = useState<{az: number, el: number, theta: number, phi: number} | null>(null);
  const [show3D, setShow3D] = useState(true);

  // 獲取所有獨特的波束角度用於 Slider
  const uniqueBeams = useMemo(() => {
    if (previewData.length === 0) return [];
    const seen = new Set<string>();
    const beams: {az: number, el: number, theta: number, phi: number}[] = [];
    previewData.forEach(row => {
      const key = `${row.Target_Az},${row.Target_El}`;
      if (!seen.has(key)) {
        seen.add(key);
        beams.push({
          az: Number(row.Target_Az),
          el: Number(row.Target_El),
          theta: Number(row.Target_Theta),
          phi: Number(row.Target_Phi)
        });
      }
    });
    return beams;
  }, [previewData]);

  const currentBeamIndex = useMemo(() => {
    if (!selectedBeam) return -1;
    return uniqueBeams.findIndex(b => b.az === selectedBeam.az && b.el === selectedBeam.el);
  }, [uniqueBeams, selectedBeam]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        setIsFullscreen(true);
      }).catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const handleCoordinateSwitch = (system: CoordinateSystem) => {
    if (system === scanRange.system) return;
    setScanRange(prev => {
      let newAzStart, newAzEnd, newElStart, newElEnd;
      if (system === 'THETA_PHI') {
        newAzStart = 90 - prev.elEnd;
        newAzEnd = 90 - prev.elStart;
        newElStart = prev.azStart;
        newElEnd = prev.azEnd;
      } else {
        newElStart = 90 - prev.azEnd;
        newElEnd = 90 - prev.azStart;
        newAzStart = prev.elStart;
        newAzEnd = prev.elEnd;
      }
      return {
        ...prev,
        system,
        azStart: Number(newAzStart.toFixed(2)),
        azEnd: Number(newAzEnd.toFixed(2)),
        elStart: Number(newElStart.toFixed(2)),
        elEnd: Number(newElEnd.toFixed(2)),
      };
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'TTD' | 'PS') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const map = await parseCalibrationFile(file);
    if (type === 'TTD') setTtdCal(map);
    else setPsCal(map);
  };

  const handleMappingUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const map = await parseMappingFile(file);
    setArrayConfig(prev => ({
      ...prev,
      topology: { ...prev.topology, customMapping: map, mappingOrder: 'CUSTOM' }
    }));
  };

  const handleCompute = useCallback(() => {
    setIsComputing(true);
    setTimeout(() => {
      try {
        const results = calculateBeamTable(arrayConfig, scanRange, ics, ttdCal, psCal);
        setPreviewData(results);
        if (results.length > 0) {
          const first = results[0];
          setSelectedBeam({ 
            az: Number(first.Target_Az), 
            el: Number(first.Target_El),
            theta: Number(first.Target_Theta),
            phi: Number(first.Target_Phi)
          });
        }
      } catch (err) {
        console.error(err);
        alert("Calculation Error.");
      } finally {
        setIsComputing(false);
      }
    }, 10);
  }, [arrayConfig, scanRange, ics, ttdCal, psCal]);

  const updateIC = (id: string, updates: Partial<ICConfig>) => {
    setIcs(prev => prev.map(ic => {
      if (ic.id !== id) return ic;
      const next = { ...ic, ...updates };
      if (next.bits && next.bits > 0) {
        next.lsb = next.type === 'TTD' ? next.max / (Math.pow(2, next.bits) - 1) : next.max / Math.pow(2, next.bits);
      }
      return next;
    }));
  };

  const renderTopologyGrid = () => {
    const { nx, ny, topology } = arrayConfig;
    const { elementsPerChip, mappingOrder, customMapping } = topology;
    const grid = [];

    for (let y = 0; y < ny; y++) {
      const row = [];
      for (let x = 0; x < nx; x++) {
        let chipId = 0, portId = 0;
        if (mappingOrder === 'CUSTOM' && customMapping && customMapping[`${x},${y}`]) {
          chipId = customMapping[`${x},${y}`].chipId;
          portId = customMapping[`${x},${y}`].portId;
        } else {
          let linearIdx = (mappingOrder === 'COL_MAJOR') ? (x * ny + y) : (y * nx + x);
          chipId = Math.floor(linearIdx / elementsPerChip);
          portId = linearIdx % elementsPerChip;
        }
        const color = CHART_COLORS[chipId % CHART_COLORS.length];
        row.push(
          <div key={`${x}-${y}`} className="group relative flex flex-col items-center justify-center border border-slate-700/50 w-10 h-10 text-[9px] transition-all hover:scale-110 hover:z-20 cursor-help rounded-md" style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}>
            <span className="font-bold opacity-40 text-slate-500">P{portId}</span>
            <span className="font-black text-[10px]" style={{ color }}>C{chipId}</span>
          </div>
        );
      }
      grid.push(<div key={y} className="flex gap-1">{row}</div>);
    }
    return <div className="flex flex-col gap-1 p-2">{grid}</div>;
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-950 text-slate-100">
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between shadow-2xl z-30 shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-blue-500 to-indigo-600 p-2 rounded-xl shadow-lg"><Layers className="text-white w-6 h-6" /></div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Beam Master</h1>
            <p className="text-[10px] text-slate-500 uppercase tracking-[0.2em] font-bold">HFSS Integrated Beam Engine</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setShow3D(!show3D)} className={`p-2.5 rounded-xl border transition-all ${show3D ? 'bg-blue-600/20 text-blue-400 border-blue-500/50' : 'bg-slate-800 text-slate-400 border-slate-700'}`} title="Toggle 3D Visualizer"><Box className="w-5 h-5" /></button>
          <button onClick={toggleFullscreen} className="p-2.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white border border-slate-700 transition-all">{isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}</button>
          <button onClick={() => setShowFormulaModal(true)} className="p-2.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white border border-slate-700 transition-all"><BookOpen className="w-5 h-5" /></button>
          <button onClick={handleCompute} disabled={isComputing} className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold transition-all ${isComputing ? 'bg-slate-800 text-slate-500' : 'bg-blue-600 hover:bg-blue-500 text-white active:scale-95 shadow-lg shadow-blue-900/20'}`}>
            <Zap className="w-4 h-4 fill-current" /> {isComputing ? 'Computing...' : 'Generate Table'}
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-72 bg-slate-900/50 border-r border-slate-800 flex flex-col overflow-y-auto p-4 gap-6 scrollbar-hide shrink-0">
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-slate-400">
              <Antenna className="w-4 h-4" /><h2 className="text-[10px] font-black uppercase tracking-widest text-slate-200">Array Configuration</h2>
            </div>
            <div className="space-y-2 bg-slate-800/20 p-3 rounded-xl border border-slate-800/50">
              <InputGroup label="Freq (GHz)" value={arrayConfig.frequencyGHz} onChange={v => setArrayConfig({...arrayConfig, frequencyGHz: v})} tiny compact />
              <div className="grid grid-cols-2 gap-2">
                <InputGroup label="Nx (Cols)" value={arrayConfig.nx} onChange={v => setArrayConfig({...arrayConfig, nx: v})} tiny compact />
                <InputGroup label="Ny (Rows)" value={arrayConfig.ny} onChange={v => setArrayConfig({...arrayConfig, ny: v})} tiny compact />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-400">
                <Activity className="w-4 h-4" />
                <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-200">Scan Range</h2>
              </div>
              <button onClick={() => handleCoordinateSwitch(scanRange.system === 'AZ_EL' ? 'THETA_PHI' : 'AZ_EL')} className="text-[8px] bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-md border border-slate-700 transition-all text-blue-400 flex items-center gap-1 font-black">
                <RotateCw className="w-2.5 h-2.5" />{scanRange.system === 'AZ_EL' ? 'AZ/EL' : 'Θ/Φ'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div className="p-3 bg-slate-800/20 rounded-xl border border-slate-800/50">
                <label className="text-[9px] font-bold text-slate-500 uppercase block mb-2">{scanRange.system === 'AZ_EL' ? 'Azimuth (Deg)' : 'Theta (Θ) (Deg)'}</label>
                <div className="grid grid-cols-3 gap-2">
                  <InputGroup label="Start" value={scanRange.azStart} onChange={v => setScanRange({...scanRange, azStart: v})} tiny compact />
                  <InputGroup label="End" value={scanRange.azEnd} onChange={v => setScanRange({...scanRange, azEnd: v})} tiny compact />
                  <InputGroup label="Step" value={scanRange.azStep} onChange={v => setScanRange({...scanRange, azStep: v})} tiny compact />
                </div>
              </div>
              <div className="p-3 bg-slate-800/20 rounded-xl border border-slate-800/50">
                <label className="text-[9px] font-bold text-slate-500 uppercase block mb-2">{scanRange.system === 'AZ_EL' ? 'Elevation (Deg)' : 'Phi (Φ) (Deg)'}</label>
                <div className="grid grid-cols-3 gap-2">
                  <InputGroup label="Start" value={scanRange.elStart} onChange={v => setScanRange({...scanRange, elStart: v})} tiny compact />
                  <InputGroup label="End" value={scanRange.elEnd} onChange={v => setScanRange({...scanRange, elEnd: v})} tiny compact />
                  <InputGroup label="Step" value={scanRange.elStep} onChange={v => setScanRange({...scanRange, elStep: v})} tiny compact />
                </div>
              </div>
            </div>
            <CoordinateDiagram system={scanRange.system} />
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-500/80">
              <Upload className="w-4 h-4" /><h2 className="text-[10px] font-black uppercase tracking-widest text-slate-200">Calibration</h2>
            </div>
            <FileUpload label="TTD Cal" onUpload={e => handleFileUpload(e, 'TTD')} active={Object.keys(ttdCal).length > 0} count={Object.keys(ttdCal).length} />
            <FileUpload label="PS Cal" onUpload={e => handleFileUpload(e, 'PS')} active={Object.keys(psCal).length > 0} count={Object.keys(psCal).length} />
          </section>
        </aside>

        <main className="flex-1 flex flex-col overflow-hidden bg-slate-950">
          {show3D && (
            <div className="flex flex-col gap-4 p-4 border-b border-slate-800 bg-slate-900/40 shrink-0">
              <div className="flex flex-col lg:flex-row gap-4">
                <div className="flex-1 relative">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-blue-400">
                      <Box className="w-4 h-4" /><span className="text-[10px] font-black uppercase tracking-widest">3D Integrated Pattern</span>
                    </div>
                    {selectedBeam && (
                      <div className="flex gap-2 text-[10px] font-bold">
                        <span className="bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full">Θ: {selectedBeam.theta}°</span>
                        <span className="bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full">Φ: {selectedBeam.phi}°</span>
                      </div>
                    )}
                  </div>
                  <div className="h-[400px] relative rounded-2xl overflow-hidden border border-slate-800 shadow-2xl">
                    {selectedBeam ? (
                      <BeamVisualizer3D config={arrayConfig} targetTheta={selectedBeam.theta} targetPhi={selectedBeam.phi} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center opacity-20"><TableIcon className="w-12 h-12" /></div>
                    )}
                    
                    {/* Beam Slider Overlay */}
                    {uniqueBeams.length > 1 && (
                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-3/4 max-w-lg bg-slate-900/80 backdrop-blur-md border border-slate-700 p-4 rounded-2xl shadow-2xl z-20 flex flex-col gap-2">
                        <div className="flex justify-between items-center px-1">
                          <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Scan Sweep</span>
                          <span className="text-[10px] font-mono text-blue-400">{currentBeamIndex + 1} / {uniqueBeams.length}</span>
                        </div>
                        <input 
                          type="range" 
                          min="0" 
                          max={uniqueBeams.length - 1} 
                          value={currentBeamIndex}
                          onChange={(e) => setSelectedBeam(uniqueBeams[parseInt(e.target.value)])}
                          className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500 hover:accent-blue-400 transition-all"
                        />
                        <div className="flex justify-between text-[8px] font-mono text-slate-600 px-0.5">
                          <span>{uniqueBeams[0].az},{uniqueBeams[0].el}</span>
                          <span>{uniqueBeams[uniqueBeams.length-1].az},{uniqueBeams[uniqueBeams.length-1].el}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full lg:w-72 flex flex-col gap-4">
                  <div className="flex-1 bg-slate-900/40 border border-slate-800 rounded-2xl p-3 overflow-hidden">
                    <div className="flex items-center gap-2 mb-2 text-slate-500">
                      <LayoutGrid className="w-3.5 h-3.5 text-blue-400" /><span className="text-[9px] font-black uppercase tracking-widest">Array Map</span>
                    </div>
                    <div className="overflow-auto h-[350px] scrollbar-hide">{renderTopologyGrid()}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-auto bg-slate-950 scrollbar-thin">
            {previewData.length > 0 ? (
              <table className="min-w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-900 z-20 border-b border-slate-800">
                  <tr>
                    {Object.keys(previewData[0]).map(header => (
                      <th key={header} className="px-4 py-3 font-black text-slate-500 uppercase text-[8px] tracking-widest whitespace-nowrap">{header.replace(/_/g, ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewData.slice(0, 1000).map((row, i) => (
                    <tr 
                      key={i} 
                      onClick={() => setSelectedBeam({ az: Number(row.Target_Az), el: Number(row.Target_El), theta: Number(row.Target_Theta), phi: Number(row.Target_Phi)})}
                      className={`cursor-pointer transition-colors ${selectedBeam?.az === Number(row.Target_Az) && selectedBeam?.el === Number(row.Target_El) ? 'bg-blue-600/20' : 'hover:bg-blue-900/10'}`}
                    >
                      {Object.entries(row).map(([key, val], j) => (
                        <td key={j} className={`px-4 py-2 font-mono text-[10px] whitespace-nowrap 
                          ${key.includes('HW') ? 'text-amber-400' : key.includes('Actual') ? 'text-blue-400' : 'text-slate-400'}`}>{val}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="h-full flex flex-col items-center justify-center opacity-20"><TableIcon className="w-16 h-16 mb-4" /><p className="font-bold uppercase tracking-[0.2em] text-sm">Engine Ready</p></div>
            )}
          </div>
        </main>
      </div>

      {showFormulaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowFormulaModal(false)}></div>
          <div className="bg-slate-900 border border-slate-700 w-full max-w-xl rounded-2xl shadow-2xl relative z-10 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white uppercase tracking-tight flex items-center gap-2"><BookOpen className="text-blue-400 w-5 h-5" /> Logic Reference</h2>
              <button onClick={() => setShowFormulaModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-6 text-xs text-slate-400 overflow-y-auto">
              <div>
                <h3 className="text-blue-400 font-black uppercase tracking-widest text-[10px] mb-2">Coordinate Definition</h3>
                <p>The system uses a spherical coordinate system where the Z-axis is the boresight (Theta 0°). X-axis represents Phi 0°, and Y-axis represents Phi 90°.</p>
              </div>
              <div className="p-4 bg-slate-950 rounded-xl border border-blue-500/20 font-mono text-blue-300">
                Pattern = ArrayFactor * ElementFactor(cos θ)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function InputGroup({ label, value, onChange, compact = false, tiny = false }: { label: string, value: number, onChange: (v: number) => void, compact?: boolean, tiny?: boolean }) {
  return (
    <div className="space-y-1 flex-1">
      <label className={`${tiny ? 'text-[8px]' : 'text-[9px]'} font-bold text-slate-500 uppercase block tracking-tighter leading-none px-0.5`}>{label}</label>
      <input type="number" step="any" className={`w-full bg-slate-950 border border-slate-700/60 rounded-lg ${compact ? 'py-1.5 px-2' : 'p-2'} text-[11px] text-slate-100 font-mono focus:ring-1 focus:ring-blue-500 outline-none transition-all`} value={value} onChange={e => onChange(parseFloat(e.target.value) || 0)} />
    </div>
  );
}

function FileUpload({ label, onUpload, active, count }: { label: string, onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void, active: boolean, count: number }) {
  return (
    <div className={`relative flex items-center gap-2 p-2 rounded-xl border transition-all ${active ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-slate-800/20 border-slate-800/50'}`}>
      <div className="flex-1">
        <span className={`text-[9px] font-black uppercase block leading-none mb-1 ${active ? 'text-emerald-400' : 'text-slate-500'}`}>{label}</span>
        <span className="text-[10px] text-slate-400 font-mono leading-none">{active ? `${count} entries` : 'Theory Only'}</span>
      </div>
      <label className="cursor-pointer">
        <input type="file" className="hidden" accept=".csv" onChange={onUpload} />
        <div className={`p-1.5 rounded-lg transition-all ${active ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-500 hover:text-white'}`}><Upload className="w-3.5 h-3.5" /></div>
      </label>
    </div>
  );
}
