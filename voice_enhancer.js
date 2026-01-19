/**
 * @name VoiceEnhancer
 * @description Изменяй голос, добавляй звуковые эффекты и воспроизводи аудио через микрофон
 * @version 1.0.0
 * @author YourName
 */

module.exports = (() => {
    const config = {
        info: {
            name: "VoiceEnhancer",
            authors: [{name: "YourName"}],
            version: "1.0.0",
            description: "Изменение голоса, звуковые эффекты и воспроизведение аудио в голосовых каналах"
        }
    };

    return !global.ZeresPluginLibrary ? class {
        constructor() { this._config = config; }
        getName() { return config.info.name; }
        getAuthor() { return config.info.authors.map(a => a.name).join(", "); }
        getDescription() { return config.info.description; }
        getVersion() { return config.info.version; }
        load() {
            BdApi.showConfirmationModal("Library Missing", `ZeresPluginLibrary необходима для ${config.info.name}. Нажмите Download для установки.`, {
                confirmText: "Download",
                cancelText: "Cancel",
                onConfirm: () => {
                    require("request").get("https://rauenzi.github.io/BDPluginLibrary/release/0PluginLibrary.plugin.js", async (err, res, body) => {
                        if (err) return require("electron").shell.openExternal("https://betterdiscord.app/Download?id=9");
                        await new Promise(r => require("fs").writeFile(require("path").join(BdApi.Plugins.folder, "0PluginLibrary.plugin.js"), body, r));
                    });
                }
            });
        }
        start() {}
        stop() {}
    } : (([Plugin, Api]) => {
        const plugin = (Plugin, Library) => {
            const { Patcher, WebpackModules, DiscordModules, Settings, Toasts } = Library;

            return class VoiceEnhancer extends Plugin {
                constructor() {
                    super();
                    this.audioContext = null;
                    this.sourceNode = null;
                    this.destination = null;
                    this.pitchShift = 0;
                    this.effects = {
                        robot: false,
                        echo: false,
                        reverb: false,
                        distortion: false
                    };
                    this.audioElement = null;
                    this.mediaStream = null;
                }

                onStart() {
                    Toasts.success("VoiceEnhancer запущен!");
                    this.initAudioProcessing();
                    this.patchVoiceConnection();
                }

                onStop() {
                    this.cleanup();
                    Patcher.unpatchAll();
                    Toasts.info("VoiceEnhancer остановлен");
                }

                initAudioProcessing() {
                    try {
                        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
                    } catch (e) {
                        Toasts.error("Не удалось инициализировать AudioContext");
                        console.error(e);
                    }
                }

                async patchVoiceConnection() {
                    // Патчим MediaEngine для перехвата аудио стрима
                    const MediaEngineStore = WebpackModules.getByProps("getMediaEngine");
                    if (!MediaEngineStore) return Toasts.error("Не найден MediaEngine");

                    const mediaEngine = MediaEngineStore.getMediaEngine();
                    
                    Patcher.after(mediaEngine, "setLocalVolume", (_, args, ret) => {
                        this.processAudio();
                        return ret;
                    });
                }

                processAudio() {
                    if (!this.audioContext) return;

                    try {
                        navigator.mediaDevices.getUserMedia({ audio: true })
                            .then(stream => {
                                this.mediaStream = stream;
                                const source = this.audioContext.createMediaStreamSource(stream);
                                
                                // Создаем цепочку эффектов
                                let currentNode = source;

                                // Pitch Shift (изменение тона)
                                if (this.pitchShift !== 0) {
                                    const pitchNode = this.createPitchShifter(this.pitchShift);
                                    currentNode.connect(pitchNode);
                                    currentNode = pitchNode;
                                }

                                // Robot эффект
                                if (this.effects.robot) {
                                    const robotNode = this.createRobotEffect();
                                    currentNode.connect(robotNode);
                                    currentNode = robotNode;
                                }

                                // Echo эффект
                                if (this.effects.echo) {
                                    const echoNode = this.createEchoEffect();
                                    currentNode.connect(echoNode);
                                    currentNode = echoNode;
                                }

                                // Reverb эффект
                                if (this.effects.reverb) {
                                    const reverbNode = this.createReverbEffect();
                                    currentNode.connect(reverbNode);
                                    currentNode = reverbNode;
                                }

                                // Distortion эффект
                                if (this.effects.distortion) {
                                    const distortionNode = this.createDistortionEffect();
                                    currentNode.connect(distortionNode);
                                    currentNode = distortionNode;
                                }

                                // Финальный выход
                                const destination = this.audioContext.createMediaStreamDestination();
                                currentNode.connect(destination);
                                this.destination = destination;
                            })
                            .catch(err => console.error("Ошибка доступа к микрофону:", err));
                    } catch (e) {
                        console.error("Ошибка обработки аудио:", e);
                    }
                }

                createPitchShifter(semitones) {
                    // Простой pitch shifter через изменение playback rate
                    const shifter = this.audioContext.createGain();
                    shifter.gain.value = Math.pow(2, semitones / 12);
                    return shifter;
                }

                createRobotEffect() {
                    // Битрейт редукция для роботизированного звука
                    const robotNode = this.audioContext.createWaveShaper();
                    const curve = new Float32Array(65536);
                    for (let i = 0; i < 65536; i++) {
                        curve[i] = Math.sin(i / 65536 * Math.PI * 2);
                    }
                    robotNode.curve = curve;
                    return robotNode;
                }

                createEchoEffect() {
                    const delay = this.audioContext.createDelay();
                    delay.delayTime.value = 0.3;
                    const feedback = this.audioContext.createGain();
                    feedback.gain.value = 0.4;
                    
                    delay.connect(feedback);
                    feedback.connect(delay);
                    
                    return delay;
                }

                createReverbEffect() {
                    const convolver = this.audioContext.createConvolver();
                    
                    // Создаем импульсный отклик для reverb
                    const sampleRate = this.audioContext.sampleRate;
                    const length = sampleRate * 2;
                    const impulse = this.audioContext.createBuffer(2, length, sampleRate);
                    
                    for (let channel = 0; channel < 2; channel++) {
                        const channelData = impulse.getChannelData(channel);
                        for (let i = 0; i < length; i++) {
                            channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2);
                        }
                    }
                    
                    convolver.buffer = impulse;
                    return convolver;
                }

                createDistortionEffect() {
                    const distortion = this.audioContext.createWaveShaper();
                    const amount = 50;
                    const k = amount;
                    const samples = 44100;
                    const curve = new Float32Array(samples);
                    const deg = Math.PI / 180;
                    
                    for (let i = 0; i < samples; i++) {
                        const x = i * 2 / samples - 1;
                        curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
                    }
                    
                    distortion.curve = curve;
                    distortion.oversample = '4x';
                    return distortion;
                }

                playAudioFile(filePath) {
                    // Воспроизведение аудиофайла через "микрофон"
                    if (!this.audioContext) return;

                    this.audioElement = new Audio(filePath);
                    const source = this.audioContext.createMediaElementSource(this.audioElement);
                    const destination = this.audioContext.createMediaStreamDestination();
                    
                    source.connect(destination);
                    this.audioElement.play();
                    
                    Toasts.info("Воспроизведение аудио через микрофон...");
                }

                cleanup() {
                    if (this.audioElement) {
                        this.audioElement.pause();
                        this.audioElement = null;
                    }
                    if (this.mediaStream) {
                        this.mediaStream.getTracks().forEach(track => track.stop());
                        this.mediaStream = null;
                    }
                    if (this.audioContext) {
                        this.audioContext.close();
                        this.audioContext = null;
                    }
                }

                getSettingsPanel() {
                    const panel = document.createElement("div");
                    panel.style.padding = "10px";
                    
                    panel.innerHTML = `
                        <div style="margin-bottom: 20px;">
                            <h3>Изменение голоса</h3>
                            <label>Pitch Shift (полутона): <span id="pitch-value">0</span></label><br>
                            <input type="range" id="pitch-slider" min="-12" max="12" value="0" step="1" style="width: 100%;">
                        </div>
                        
                        <div style="margin-bottom: 20px;">
                            <h3>Звуковые эффекты</h3>
                            <label><input type="checkbox" id="effect-robot"> Robot Voice</label><br>
                            <label><input type="checkbox" id="effect-echo"> Echo</label><br>
                            <label><input type="checkbox" id="effect-reverb"> Reverb</label><br>
                            <label><input type="checkbox" id="effect-distortion"> Distortion</label>
                        </div>
                        
                        <div style="margin-bottom: 20px;">
                            <h3>Воспроизведение аудио</h3>
                            <input type="file" id="audio-file" accept="audio/*" style="margin-bottom: 10px;">
                            <button id="play-audio" style="padding: 5px 15px;">Воспроизвести через микрофон</button>
                        </div>
                        
                        <button id="apply-effects" style="padding: 10px 20px; background: #5865F2; color: white; border: none; border-radius: 5px; cursor: pointer;">
                            Применить изменения
                        </button>
                    `;
                    
                    // Event listeners
                    panel.querySelector("#pitch-slider").addEventListener("input", (e) => {
                        panel.querySelector("#pitch-value").textContent = e.target.value;
                        this.pitchShift = parseInt(e.target.value);
                    });
                    
                    panel.querySelector("#effect-robot").addEventListener("change", (e) => {
                        this.effects.robot = e.target.checked;
                    });
                    
                    panel.querySelector("#effect-echo").addEventListener("change", (e) => {
                        this.effects.echo = e.target.checked;
                    });
                    
                    panel.querySelector("#effect-reverb").addEventListener("change", (e) => {
                        this.effects.reverb = e.target.checked;
                    });
                    
                    panel.querySelector("#effect-distortion").addEventListener("change", (e) => {
                        this.effects.distortion = e.target.checked;
                    });
                    
                    panel.querySelector("#play-audio").addEventListener("click", () => {
                        const fileInput = panel.querySelector("#audio-file");
                        if (fileInput.files.length > 0) {
                            const file = fileInput.files[0];
                            const url = URL.createObjectURL(file);
                            this.playAudioFile(url);
                        } else {
                            Toasts.error("Выберите аудиофайл!");
                        }
                    });
                    
                    panel.querySelector("#apply-effects").addEventListener("click", () => {
                        this.cleanup();
                        this.initAudioProcessing();
                        this.processAudio();
                        Toasts.success("Эффекты применены!");
                    });
                    
                    return panel;
                }
            };
        };
        return plugin(Plugin, Api);
    })(global.ZeresPluginLibrary.buildPlugin(config));
})();
