// Professional 3D Chat Platform - Main Application
class Professional3DChatPlatform {
    constructor() {
        this.socket = null;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.avatars = new Map();
        this.currentUser = null;
        this.currentRoom = 'lobby';
        this.isRecording = false;
        this.mediaRecorder = null;
        this.audioChunks = [];
        this.recordStartTime = 0;
        
        this.rooms = {
            lobby: { name: 'Main Lobby', environment: 'indoor', maxUsers: 50 },
            gaming: { name: 'Gaming Zone', environment: 'gaming', maxUsers: 30 },
            private: { name: 'Private Room', environment: 'cozy', maxUsers: 10 },
            outdoor: { name: 'Outdoor Park', environment: 'outdoor', maxUsers: 100 }
        };
        
        this.init();
    }

    async init() {
        console.log('Initializing 3D Chat Platform...');
        this.setupEventListeners();
        this.initializeSocket();
        await this.setupAudioContext();
        this.showJoinModal();
    }

    initializeSocket() {
        this.socket = io();
        
        this.socket.on('connect', () => {
            console.log('Connected to server');
        });

        this.socket.on('room-joined', (data) => {
            console.log('Room joined:', data);
            this.currentUser = data.userId;
            this.hideJoinModal();
            this.initialize3DScene();
            this.updateRoomInfo(data.roomInfo);
        });

        this.socket.on('room-users', (users) => {
            console.log('Room users:', users);
            users.forEach(user => this.addAvatar(user));
            this.updateUserCount(users.length + 1);
        });

        this.socket.on('user-joined', (user) => {
            console.log('User joined:', user);
            this.addAvatar(user);
            this.addSystemMessage(`${user.username} joined the room`);
        });

        this.socket.on('user-left', (userId) => {
            console.log('User left:', userId);
            this.removeAvatar(userId);
            this.addSystemMessage('A user left the room');
        });

        this.socket.on('user-moved', (data) => {
            this.updateAvatarPosition(data.userId, data.position, data.rotation);
        });

        this.socket.on('message-received', (message) => {
            console.log('Message received:', message);
            this.displayMessage(message);
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
            this.addSystemMessage('Disconnected from server');
        });
    }

    async setupAudioContext() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.audioStream = stream;
            
            this.mediaRecorder = new MediaRecorder(stream, {
                mimeType: 'audio/webm;codecs=opus'
            });
            
            this.mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    this.audioChunks.push(event.data);
                }
            };
            
            this.mediaRecorder.onstop = () => {
                this.processVoiceMessage();
            };
            
        } catch (error) {
            console.warn('Microphone access denied:', error);
        }
    }

    initialize3DScene() {
        console.log('Initializing 3D scene...');
        const container = document.getElementById('three-viewport');
        
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000011);
        this.scene.fog = new THREE.Fog(0x000011, 10, 100);

        this.camera = new THREE.PerspectiveCamera(
            75, 
            container.clientWidth / container.clientHeight, 
            0.1, 
            1000
        );
        this.camera.position.set(0, 5, 10);

        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        container.appendChild(this.renderer.domElement);

        this.setupControls(container);
        this.setupLighting();
        this.setupEnvironment(this.currentRoom);
        this.addUserAvatar();
        this.animate();
        this.hideLoadingScreen();
        this.setupMovementControls();
        this.showChatPanel();
    }

    setupControls(container) {
        if (typeof THREE.OrbitControls !== 'undefined') {
            this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
            this.controls.enableDamping = true;
            this.controls.dampingFactor = 0.05;
            this.controls.maxPolarAngle = Math.PI / 2;
            console.log('OrbitControls initialized');
        } else {
            this.setupBasicControls(container);
        }
    }

    setupBasicControls(container) {
        let isMouseDown = false;
        let mouseX = 0, mouseY = 0;
        
        container.addEventListener('mousedown', (e) => {
            isMouseDown = true;
            mouseX = e.clientX;
            mouseY = e.clientY;
        });
        
        container.addEventListener('mousemove', (e) => {
            if (!isMouseDown) return;
            
            const deltaX = e.clientX - mouseX;
            const deltaY = e.clientY - mouseY;
            
            this.camera.position.x += deltaX * 0.01;
            this.camera.position.y -= deltaY * 0.01;
            
            mouseX = e.clientX;
            mouseY = e.clientY;
        });
        
        container.addEventListener('mouseup', () => {
            isMouseDown = false;
        });
    }

    setupLighting() {
        const ambientLight = new THREE.AmbientLight(0x404040, 0.6);
        this.scene.add(ambientLight);

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(10, 20, 10);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        this.scene.add(directionalLight);

        const accent1 = new THREE.PointLight(0x6366f1, 0.5, 20);
        accent1.position.set(-10, 5, -10);
        this.scene.add(accent1);

        const accent2 = new THREE.PointLight(0x8b5cf6, 0.5, 20);
        accent2.position.set(10, 5, -10);
        this.scene.add(accent2);
    }

    setupEnvironment(roomType) {
        const objectsToRemove = [];
        this.scene.traverse((child) => {
            if (child.userData.isEnvironment) {
                objectsToRemove.push(child);
            }
        });
        objectsToRemove.forEach(obj => this.scene.remove(obj));

        const floorGeometry = new THREE.PlaneGeometry(50, 50);
        let floorColor = 0x2a2a2a;
        
        switch (roomType) {
            case 'gaming': 
                floorColor = 0x1a1a1a; 
                this.scene.fog = new THREE.Fog(0x1a0a1a, 10, 100);
                break;
            case 'private': 
                floorColor = 0x4a3c2a; 
                this.scene.fog = new THREE.Fog(0x2a1a0a, 10, 100);
                break;
            case 'outdoor': 
                floorColor = 0x228B22; 
                this.scene.fog = new THREE.Fog(0x87CEEB, 20, 150);
                break;
            default:
                this.scene.fog = new THREE.Fog(0x000011, 10, 100);
        }
        
        const floorMaterial = new THREE.MeshLambertMaterial({ 
            color: floorColor,
            transparent: true,
            opacity: 0.8
        });
        const floor = new THREE.Mesh(floorGeometry, floorMaterial);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        floor.userData.isEnvironment = true;
        this.scene.add(floor);

        if (roomType === 'lobby') {
            const deskGeometry = new THREE.BoxGeometry(6, 3, 2);
            const deskMaterial = new THREE.MeshLambertMaterial({ color: 0x8B4513 });
            const desk = new THREE.Mesh(deskGeometry, deskMaterial);
            desk.position.set(0, 1.5, -15);
            desk.castShadow = true;
            desk.userData.isEnvironment = true;
            this.scene.add(desk);
        } else if (roomType === 'gaming') {
            for (let i = 0; i < 4; i++) {
                const podGeometry = new THREE.CylinderGeometry(1, 1, 0.5);
                const podMaterial = new THREE.MeshLambertMaterial({ color: 0x6366f1 });
                const pod = new THREE.Mesh(podGeometry, podMaterial);
                
                const angle = (i / 4) * Math.PI * 2;
                pod.position.set(
                    Math.cos(angle) * 8,
                    0.25,
                    Math.sin(angle) * 8
                );
                pod.userData.isEnvironment = true;
                this.scene.add(pod);
            }
        } else if (roomType === 'outdoor') {
            for (let i = 0; i < 8; i++) {
                const treeGeometry = new THREE.ConeGeometry(1, 4);
                const treeMaterial = new THREE.MeshLambertMaterial({ color: 0x228B22 });
                const tree = new THREE.Mesh(treeGeometry, treeMaterial);
                
                tree.position.set(
                    (Math.random() - 0.5) * 40,
                    2,
                    (Math.random() - 0.5) * 40
                );
                tree.userData.isEnvironment = true;
                this.scene.add(tree);
            }
        }
    }

    addUserAvatar() {
        const avatarGeometry = new THREE.CylinderGeometry(0.4, 0.4, 1.5, 8);
        const avatarMaterial = new THREE.MeshLambertMaterial({ 
            color: 0x6366f1 
        });
        const avatar = new THREE.Mesh(avatarGeometry, avatarMaterial);
        avatar.position.set(0, 0.75, 0);
        avatar.castShadow = true;
        avatar.userData.isUserAvatar = true;
        avatar.userData.userId = this.currentUser;
        
        const headGeometry = new THREE.SphereGeometry(0.3, 8, 6);
        const headMaterial = new THREE.MeshLambertMaterial({ color: 0x8b5cf6 });
        const head = new THREE.Mesh(headGeometry, headMaterial);
        head.position.set(0, 1.4, 0);
        head.castShadow = true;
        this.scene.add(head);
        
        this.avatars.set(this.currentUser, avatar);
        this.scene.add(avatar);
        
        console.log('User avatar added');
    }

    addAvatar(user) {
        const avatarGeometry = new THREE.CylinderGeometry(0.4, 0.4, 1.5, 8);
        const avatarMaterial = new THREE.MeshLambertMaterial({ 
            color: user.color || 0x8b5cf6 
        });
        const avatar = new THREE.Mesh(avatarGeometry, avatarMaterial);
        avatar.position.set(
            user.position?.x || (Math.random() - 0.5) * 10,
            0.75,
            user.position?.z || (Math.random() - 0.5) * 10
        );
        avatar.castShadow = true;
        avatar.userData.userId = user.userId;
        
        const headGeometry = new THREE.SphereGeometry(0.3, 8, 6);
        const headMaterial = new THREE.MeshLambertMaterial({ 
            color: user.color || 0x8b5cf6 
        });
        const head = new THREE.Mesh(headGeometry, headMaterial);
        head.position.copy(avatar.position);
        head.position.y += 1.4;
        head.castShadow = true;
        this.scene.add(head);
        
        this.avatars.set(user.userId, avatar);
        this.scene.add(avatar);
    }

    updateAvatarPosition(userId, position, rotation) {
        const avatar = this.avatars.get(userId);
        if (avatar) {
            avatar.position.set(position.x, position.y, position.z);
            avatar.rotation.set(rotation.x, rotation.y, rotation.z);
        }
    }

    removeAvatar(userId) {
        const avatar = this.avatars.get(userId);
        if (avatar) {
            this.scene.remove(avatar);
            this.avatars.delete(userId);
        }
    }

    setupMovementControls() {
        const keys = {
            KeyW: false, KeyA: false, KeyS: false, KeyD: false,
            ArrowUp: false, ArrowLeft: false, ArrowDown: false, ArrowRight: false
        };

        document.addEventListener('keydown', (event) => {
            if (keys.hasOwnProperty(event.code)) {
                keys[event.code] = true;
            }
        });

        document.addEventListener('keyup', (event) => {
            if (keys.hasOwnProperty(event.code)) {
                keys[event.code] = false;
            }
        });

        const updateMovement = () => {
            const userAvatar = this.avatars.get(this.currentUser);
            if (!userAvatar) return;

            const moveSpeed = 0.1;
            let moved = false;

            if (keys.KeyW || keys.ArrowUp) {
                userAvatar.position.z -= moveSpeed;
                moved = true;
            }
            if (keys.KeyS || keys.ArrowDown) {
                userAvatar.position.z += moveSpeed;
                moved = true;
            }
            if (keys.KeyA || keys.ArrowLeft) {
                userAvatar.position.x -= moveSpeed;
                moved = true;
            }
            if (keys.KeyD || keys.ArrowRight) {
                userAvatar.position.x += moveSpeed;
                moved = true;
            }

            if (moved && this.socket) {
                this.socket.emit('position-update', {
                    position: {
                        x: userAvatar.position.x,
                        y: userAvatar.position.y, 
                        z: userAvatar.position.z
                    },
                    rotation: {
                        x: userAvatar.rotation.x,
                        y: userAvatar.rotation.y,
                        z: userAvatar.rotation.z
                    }
                });
            }
        };

        setInterval(updateMovement, 50);
    }

    setupEventListeners() {
        console.log('Setting up event listeners...');
        
        // Join modal events
        const joinAnonymousBtn = document.getElementById('join-anonymous');
        const joinWithNameBtn = document.getElementById('join-with-name');
        
        if (joinAnonymousBtn) {
            joinAnonymousBtn.onclick = () => {
                console.log('Join Anonymous clicked');
                this.joinRoom(true);
            };
        }
        
        if (joinWithNameBtn) {
            joinWithNameBtn.onclick = () => {
                console.log('Join with Name clicked');  
                this.joinRoom(false);
            };
        }

        // Chat functionality
        const sendBtn = document.getElementById('send-btn');
        if (sendBtn) {
            sendBtn.onclick = () => this.sendMessage();
        }

        const messageInput = document.getElementById('message-input');
        if (messageInput) {
            messageInput.onkeypress = (e) => {
                if (e.key === 'Enter') this.sendMessage();
            };
        }

        // Voice recording
        const voiceBtn = document.getElementById('voice-record-btn');
        if (voiceBtn) {
            voiceBtn.onmousedown = () => this.startVoiceRecording();
            voiceBtn.onmouseup = () => this.stopVoiceRecording();
            voiceBtn.onmouseleave = () => this.stopVoiceRecording();
        }

        // Room selection
        document.querySelectorAll('.room-btn').forEach(btn => {
            btn.onclick = () => this.switchRoom(btn.dataset.room);
        });

        // Window resize
        window.addEventListener('resize', () => this.onWindowResize());
    }

    joinRoom(anonymous) {
        console.log('Joining room, anonymous:', anonymous);
        const username = anonymous ? '' : document.getElementById('username-input').value;
        const avatar = document.getElementById('avatar-select').value;
        const room = document.getElementById('room-select').value;

        this.currentRoom = room;

        this.socket.emit('join-room', {
            roomId: room,
            username: username || null,
            avatar: avatar,
            isAnonymous: anonymous
        });
    }

    switchRoom(roomId) {
        if (roomId === this.currentRoom) return;

        document.querySelectorAll('.room-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.room === roomId);
        });

        this.currentRoom = roomId;
        this.setupEnvironment(roomId);
        this.updateRoomInfo({ id: roomId, type: this.rooms[roomId].name });
        this.addSystemMessage(`Switched to ${this.rooms[roomId].name}`);
    }

    sendMessage() {
        const input = document.getElementById('message-input');
        const text = input.value.trim();
        
        if (text && this.socket) {
            this.socket.emit('chat-message', { text });
            input.value = '';
        }
    }

    startVoiceRecording() {
        if (!this.mediaRecorder || this.isRecording) return;

        this.isRecording = true;
        this.audioChunks = [];
        
        const btn = document.getElementById('voice-record-btn');
        btn.classList.add('recording');
        btn.textContent = '🔴';
        
        this.mediaRecorder.start(100);
        this.recordStartTime = Date.now();
    }

    stopVoiceRecording() {
        if (!this.isRecording) return;

        this.isRecording = false;
        this.mediaRecorder.stop();
        
        const btn = document.getElementById('voice-record-btn');
        btn.classList.remove('recording');
        btn.textContent = '🎤';
    }

    async processVoiceMessage() {
        if (this.audioChunks.length === 0) return;

        const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm;codecs=opus' });
        const duration = (Date.now() - this.recordStartTime) / 1000;
        
        this.addSystemMessage(`Voice message recorded (${duration.toFixed(1)}s)`);
    }

    displayMessage(message) {
        const messagesContainer = document.getElementById('chat-messages');
        if (!messagesContainer) return;

        const messageEl = document.createElement('div');
        messageEl.style.marginBottom = '10px';
        messageEl.style.padding = '8px';
        messageEl.style.background = 'rgba(99, 102, 241, 0.1)';
        messageEl.style.borderRadius = '8px';
        messageEl.style.borderLeft = '3px solid #6366f1';
        
        const time = new Date(message.timestamp).toLocaleTimeString();
        
        messageEl.innerHTML = `
            <div style="font-size: 0.75rem; color: #9ca3af; margin-bottom: 4px;">
                ${message.username} • ${time}
            </div>
            <div style="font-size: 0.875rem;">
                ${this.escapeHtml(message.text)}
            </div>
        `;
        
        messagesContainer.appendChild(messageEl);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    addSystemMessage(text) {
        const messagesContainer = document.getElementById('chat-messages');
        if (!messagesContainer) return;

        const messageEl = document.createElement('div');
        messageEl.style.marginBottom = '8px';
        messageEl.style.padding = '6px';
        messageEl.style.background = 'rgba(34, 197, 94, 0.1)';
        messageEl.style.borderRadius = '6px';
        messageEl.style.borderLeft = '3px solid #22c55e';
        messageEl.style.fontSize = '0.8rem';
        messageEl.style.color = '#22c55e';
        messageEl.style.fontStyle = 'italic';
        
        messageEl.textContent = text;
        
        messagesContainer.appendChild(messageEl);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    updateUserCount(count) {
        const userCountEl = document.getElementById('user-count');
        if (userCountEl) {
            userCountEl.textContent = count;
        }
    }

    updateRoomInfo(roomInfo) {
        const roomNameEl = document.getElementById('room-name');
        if (roomNameEl) {
            roomNameEl.textContent = roomInfo.type || this.rooms[roomInfo.id]?.name || roomInfo.id;
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    showJoinModal() {
        console.log('Showing join modal...');
        const modal = document.getElementById('join-modal');
        const loading = document.getElementById('loading-screen');
        
        if (modal) {
            modal.style.display = 'flex';
            console.log('Join modal displayed');
        }
        
        if (loading) {
            loading.style.display = 'none';
            console.log('Loading screen hidden');
        }
    }

    hideJoinModal() {
        const modal = document.getElementById('join-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    hideLoadingScreen() {
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            loadingScreen.style.opacity = '0';
            setTimeout(() => {
                loadingScreen.style.display = 'none';
            }, 500);
        }
    }

    showChatPanel() {
        const chatPanel = document.getElementById('chat-panel');
        if (chatPanel) {
            chatPanel.style.display = 'block';
        }
    }

    onWindowResize() {
        if (!this.camera || !this.renderer) return;

        const container = document.getElementById('three-viewport');
        this.camera.aspect = container.clientWidth / container.clientHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(container.clientWidth, container.clientHeight);
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        
        if (this.controls && this.controls.update) {
            this.controls.update();
        }
        
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
    }
}

// Game System
class GameSystem {
    constructor() {
        this.currentGame = null;
        this.gameModal = document.getElementById('game-modal');
        this.gameContent = document.getElementById('game-content');
        this.gameTitle = document.getElementById('game-title');
        
        this.setupGameEvents();
    }

    setupGameEvents() {
        // Snake Game
        document.getElementById('snake-game')?.addEventListener('click', () => {
            this.startGame('snake', '🐍 Snake Game');
        });

        // Tic-Tac-Toe
        document.getElementById('tic-tac-toe')?.addEventListener('click', () => {
            this.startGame('tictactoe', '⭕ Tic-Tac-Toe');
        });

        // Pong
        document.getElementById('pong-game')?.addEventListener('click', () => {
            this.startGame('pong', '🏓 Pong');
        });

        // Memory Game
        document.getElementById('memory-game')?.addEventListener('click', () => {
            this.startGame('memory', '🧠 Memory Game');
        });

        // Close game
        document.getElementById('close-game')?.addEventListener('click', () => {
            this.closeGame();
        });
    }

    startGame(gameType, title) {
        this.gameTitle.textContent = title;
        this.gameModal.style.display = 'flex';
        
        // Hide all game containers
        document.getElementById('snake-container').style.display = 'none';
        document.getElementById('ttt-container').style.display = 'none';
        document.getElementById('pong-container').style.display = 'none';
        document.getElementById('memory-container').style.display = 'none';

        switch(gameType) {
            case 'snake':
                document.getElementById('snake-container').style.display = 'block';
                this.startSnakeGame();
                break;
            case 'tictactoe':
                document.getElementById('ttt-container').style.display = 'block';
                this.startTicTacToe();
                break;
            case 'pong':
                document.getElementById('pong-container').style.display = 'block';
                this.startPongGame();
                break;
            case 'memory':
                document.getElementById('memory-container').style.display = 'block';
                this.startMemoryGame();
                break;
        }
    }

    closeGame() {
        this.gameModal.style.display = 'none';
        this.currentGame = null;
    }

    // Snake Game
    startSnakeGame() {
        const canvas = document.getElementById('snake-canvas');
        const ctx = canvas.getContext('2d');
        const scoreEl = document.getElementById('snake-score');
        
        let snake = [{x: 200, y: 200}];
        let food = {x: 100, y: 100};
        let dx = 0, dy = 0;
        let score = 0;
        let gameRunning = true;

        const gameLoop = () => {
            if (!gameRunning) return;

            // Clear canvas
            ctx.fillStyle = 'black';
            ctx.fillRect(0, 0, 400, 400);

            // Move snake
            if (dx !== 0 || dy !== 0) {
                const head = {x: snake[0].x + dx, y: snake[0].y + dy};
                
                // Check walls
                if (head.x < 0 || head.x >= 400 || head.y < 0 || head.y >= 400) {
                    gameRunning = false;
                    ctx.fillStyle = 'red';
                    ctx.font = '30px Arial';
                    ctx.textAlign = 'center';
                    ctx.fillText('Game Over!', 200, 200);
                    return;
                }

                // Check self collision
                if (snake.some(segment => segment.x === head.x && segment.y === head.y)) {
                    gameRunning = false;
                    ctx.fillStyle = 'red';
                    ctx.font = '30px Arial';
                    ctx.textAlign = 'center';
                    ctx.fillText('Game Over!', 200, 200);
                    return;
                }

                snake.unshift(head);

                // Check food
                if (head.x === food.x && head.y === food.y) {
                    score += 10;
                    scoreEl.textContent = score;
                    food = {
                        x: Math.floor(Math.random() * 20) * 20,
                        y: Math.floor(Math.random() * 20) * 20
                    };
                } else {
                    snake.pop();
                }
            }

            // Draw snake
            ctx.fillStyle = '#6366f1';
            snake.forEach(segment => {
                ctx.fillRect(segment.x, segment.y, 18, 18);
            });

            // Draw food
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(food.x, food.y, 18, 18);

            setTimeout(gameLoop, 150);
        };

        // Controls
        const handleKeyDown = (e) => {
            switch(e.key) {
                case 'ArrowUp': if (dy === 0) { dx = 0; dy = -20; } break;
                case 'ArrowDown': if (dy === 0) { dx = 0; dy = 20; } break;
                case 'ArrowLeft': if (dx === 0) { dx = -20; dy = 0; } break;
                case 'ArrowRight': if (dx === 0) { dx = 20; dy = 0; } break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        gameLoop();

        // Restart button
        document.getElementById('snake-restart').onclick = () => {
            gameRunning = false;
            document.removeEventListener('keydown', handleKeyDown);
            score = 0;
            scoreEl.textContent = score;
            this.startSnakeGame();
        };
    }

    // Tic-Tac-Toe Game
    startTicTacToe() {
        const cells = document.querySelectorAll('.ttt-cell');
        const status = document.getElementById('ttt-status');
        let currentPlayer = 'X';
        let board = ['', '', '', '', '', '', '', '', ''];
        let gameActive = true;

        cells.forEach((cell, index) => {
            cell.textContent = '';
            cell.disabled = false;
            cell.onclick = () => {
                if (board[index] === '' && gameActive) {
                    board[index] = currentPlayer;
                    cell.textContent = currentPlayer;
                    
                    if (this.checkWinner(board, currentPlayer)) {
                        status.textContent = `${currentPlayer} Wins! 🎉`;
                        gameActive = false;
                        cells.forEach(c => c.disabled = true);
                    } else if (board.every(cell => cell !== '')) {
                        status.textContent = "It's a Tie! 🤝";
                        gameActive = false;
                    } else {
                        currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
                        status.textContent = `${currentPlayer}'s turn`;
                        
                        // Simple AI for O
                        if (currentPlayer === 'O' && gameActive) {
                            setTimeout(() => this.makeAIMove(board, cells, status), 500);
                        }
                    }
                }
            };
        });

        // Restart button
        document.getElementById('ttt-restart').onclick = () => {
            this.startTicTacToe();
        };
    }

    makeAIMove(board, cells, status) {
        const emptyCells = board.map((cell, index) => cell === '' ? index : null).filter(val => val !== null);
        
        if (emptyCells.length > 0) {
            const randomIndex = emptyCells[Math.floor(Math.random() * emptyCells.length)];
            board[randomIndex] = 'O';
            cells[randomIndex].textContent = 'O';
            
            if (this.checkWinner(board, 'O')) {
                status.textContent = "O Wins! 🤖";
                cells.forEach(c => c.disabled = true);
            } else if (board.every(cell => cell !== '')) {
                status.textContent = "It's a Tie! 🤝";
            } else {
                status.textContent = "X's turn";
            }
        }
    }

    checkWinner(board, player) {
        const winPatterns = [
            [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
            [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
            [0, 4, 8], [2, 4, 6] // Diagonals
        ];
        
        return winPatterns.some(pattern => 
            pattern.every(index => board[index] === player)
        );
    }

    // Pong Game
    startPongGame() {
        const canvas = document.getElementById('pong-canvas');
        const ctx = canvas.getContext('2d');
        const playerScoreEl = document.getElementById('player-score');
        const aiScoreEl = document.getElementById('ai-score');
        
        let playerScore = 0;
        let aiScore = 0;
        let gameRunning = true;

        const game = {
            ball: { x: 300, y: 150, dx: 3, dy: 2, size: 8 },
            player: { x: 10, y: 125, width: 10, height: 50, speed: 5 },
            ai: { x: 580, y: 125, width: 10, height: 50, speed: 3 }
        };

        const keys = { w: false, s: false };

        const handleKeyDown = (e) => {
            if (e.key.toLowerCase() === 'w') keys.w = true;
            if (e.key.toLowerCase() === 's') keys.s = true;
        };

        const handleKeyUp = (e) => {
            if (e.key.toLowerCase() === 'w') keys.w = false;
            if (e.key.toLowerCase() === 's') keys.s = false;
        };

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('keyup', handleKeyUp);

        const gameLoop = () => {
            if (!gameRunning) return;

            // Clear canvas
            ctx.fillStyle = 'black';
            ctx.fillRect(0, 0, 600, 300);

            // Move player
            if (keys.w && game.player.y > 0) game.player.y -= game.player.speed;
            if (keys.s && game.player.y < 250) game.player.y += game.player.speed;

            // Move AI
            const aiCenter = game.ai.y + game.ai.height / 2;
            const ballY = game.ball.y;
            if (aiCenter < ballY - 10) game.ai.y += game.ai.speed;
            if (aiCenter > ballY + 10) game.ai.y -= game.ai.speed;

            // Move ball
            game.ball.x += game.ball.dx;
            game.ball.y += game.ball.dy;

            // Ball collision with top/bottom
            if (game.ball.y <= 0 || game.ball.y >= 300) game.ball.dy *= -1;

            // Ball collision with paddles
            if (game.ball.x <= 20 && 
                game.ball.y >= game.player.y && 
                game.ball.y <= game.player.y + game.player.height) {
                game.ball.dx *= -1;
            }

            if (game.ball.x >= 570 && 
                game.ball.y >= game.ai.y && 
                game.ball.y <= game.ai.y + game.ai.height) {
                game.ball.dx *= -1;
            }

            // Score
            if (game.ball.x < 0) {
                aiScore++;
                aiScoreEl.textContent = aiScore;
                game.ball.x = 300;
                game.ball.y = 150;
                game.ball.dx = 3;
            }

            if (game.ball.x > 600) {
                playerScore++;
                playerScoreEl.textContent = playerScore;
                game.ball.x = 300;
                game.ball.y = 150;
                game.ball.dx = -3;
            }

            // Draw everything
            ctx.fillStyle = 'white';
            ctx.fillRect(game.player.x, game.player.y, game.player.width, game.player.height);
            ctx.fillRect(game.ai.x, game.ai.y, game.ai.width, game.ai.height);
            ctx.fillRect(game.ball.x, game.ball.y, game.ball.size, game.ball.size);

            // Center line
            for (let i = 0; i < 300; i += 20) {
                ctx.fillRect(295, i, 10, 10);
            }

            requestAnimationFrame(gameLoop);
        };

        gameLoop();

        // Restart button
        document.getElementById('pong-restart').onclick = () => {
            gameRunning = false;
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('keyup', handleKeyUp);
            playerScore = 0;
            aiScore = 0;
            playerScoreEl.textContent = playerScore;
            aiScoreEl.textContent = aiScore;
            this.startPongGame();
        };
    }

    // Memory Game
    startMemoryGame() {
        const board = document.getElementById('memory-board');
        const movesEl = document.getElementById('memory-moves');
        const pairsEl = document.getElementById('memory-pairs');
        
        const symbols = ['🎮', '🎯', '🎲', '🎨', '🎭', '🎪', '🎸', '🎺'];
        const cards = [...symbols, ...symbols];
        let flippedCards = [];
        let moves = 0;
        let pairs = 0;

        // Shuffle cards
        for (let i = cards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cards[i], cards[j]] = [cards[j], cards[i]];
        }

        board.innerHTML = '';

        cards.forEach((symbol, index) => {
            const card = document.createElement('button');
            card.className = 'memory-card';
            card.style.cssText = `
                background: rgba(99, 102, 241, 0.2);
                border: 2px solid #6366f1;
                border-radius: 8px;
                color: white;
                font-size: 2rem;
                cursor: pointer;
                transition: all 0.3s ease;
            `;
            card.textContent = '?';
            card.dataset.symbol = symbol;
            card.dataset.index = index;

            card.onclick = () => {
                if (flippedCards.length === 2 || card.textContent !== '?') return;

                card.textContent = symbol;
                card.style.background = 'rgba(139, 92, 246, 0.4)';
                flippedCards.push(card);

                if (flippedCards.length === 2) {
                    moves++;
                    movesEl.textContent = moves;

                    if (flippedCards[0].dataset.symbol === flippedCards[1].dataset.symbol) {
                        pairs++;
                        pairsEl.textContent = pairs;
                        flippedCards = [];

                        if (pairs === 8) {
                            setTimeout(() => {
                                alert(`Congratulations! You won in ${moves} moves! 🎉`);
                            }, 500);
                        }
                    } else {
                        setTimeout(() => {
                            flippedCards.forEach(flipCard => {
                                flipCard.textContent = '?';
                                flipCard.style.background = 'rgba(99, 102, 241, 0.2)';
                            });
                            flippedCards = [];
                        }, 1000);
                    }
                }
            };

            board.appendChild(card);
        });

        // Restart button
        document.getElementById('memory-restart').onclick = () => {
            this.startMemoryGame();
        };
    }
}

// Initialize everything
let app;
let gameSystem;

document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM Content Loaded - Starting app');
    app = new Professional3DChatPlatform();
    gameSystem = new GameSystem();
    
    // Make app globally accessible
    window.app = app;
    window.gameSystem = gameSystem;
});
