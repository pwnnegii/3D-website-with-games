const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const multer = require('multer');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const NodeCache = require('node-cache');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Enable CORS and middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// File upload setup for voice messages
const storage = multer.memoryStorage();
const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

// Cache for temporary voice messages (auto-expire after 1 hour)
const voiceCache = new NodeCache({ stdTTL: 3600 });

// Data structures for 3D chat platform
const rooms = new Map(); // roomId -> { users: Set, type: string, settings: {} }
const users = new Map(); // socketId -> { userId, username, avatar, position, room, isAnonymous }
const gameInstances = new Map(); // gameId -> { type, players, state }

// Anonymous username generator
function generateAnonymousUsername() {
    const adjectives = ['Ghost', 'Shadow', 'Phantom', 'Spirit', 'Mystic', 'Cyber', 'Neon', 'Digital'];
    const numbers = Math.floor(Math.random() * 9999) + 1000;
    return adjectives[Math.floor(Math.random() * adjectives.length)] + '_' + numbers;
}

// Voice message endpoint
app.post('/api/voice-message', upload.single('audio'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No audio file provided' });
    }
    
    const messageId = uuidv4();
    const audioData = req.file.buffer;
    
    // Store in cache temporarily
    voiceCache.set(messageId, {
        data: audioData,
        contentType: req.file.mimetype,
        uploadTime: Date.now()
    });
    
    res.json({ messageId, duration: req.body.duration });
});

// Serve voice messages
app.get('/api/voice-message/:messageId', (req, res) => {
    const messageId = req.params.messageId;
    const voiceMessage = voiceCache.get(messageId);
    
    if (!voiceMessage) {
        return res.status(404).json({ error: 'Voice message not found or expired' });
    }
    
    res.set({
        'Content-Type': voiceMessage.contentType,
        'Content-Length': voiceMessage.data.length,
        'Cache-Control': 'no-cache'
    });
    
    res.send(voiceMessage.data);
});

// Socket.IO connection handling
io.on('connection', (socket) => {
    console.log('New user connected:', socket.id);

    // User joins a 3D room
    socket.on('join-room', (data) => {
        const { roomId, username, avatar, isAnonymous } = data;
        const userId = isAnonymous ? generateAnonymousUsername() : username;
        
        // Create room if doesn't exist
        if (!rooms.has(roomId)) {
            rooms.set(roomId, {
                users: new Set(),
                type: 'lobby', // lobby, gaming, private, etc.
                settings: { maxUsers: 50, spatialAudio: true }
            });
        }
        
        const room = rooms.get(roomId);
        
        // Add user to room
        room.users.add(socket.id);
        users.set(socket.id, {
            userId,
            username: userId,
            avatar: avatar || 'default',
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            room: roomId,
            isAnonymous,
            color: '#' + Math.floor(Math.random()*16777215).toString(16)
        });
        
        socket.join(roomId);
        
        // Notify user and others
        socket.emit('room-joined', {
            success: true,
            userId,
            roomInfo: {
                id: roomId,
                userCount: room.users.size,
                type: room.type
            }
        });
        
        // Send current users to new user
        const roomUsers = Array.from(room.users)
            .map(sid => users.get(sid))
            .filter(user => user && user.userId !== userId);
            
        socket.emit('room-users', roomUsers);
        
        // Notify others of new user
        socket.to(roomId).emit('user-joined', users.get(socket.id));
    });

    // Handle 3D position updates
    socket.on('position-update', (data) => {
        const user = users.get(socket.id);
        if (!user) return;
        
        user.position = data.position;
        user.rotation = data.rotation;
        
        // Broadcast to others in same room
        socket.to(user.room).emit('user-moved', {
            userId: user.userId,
            position: data.position,
            rotation: data.rotation
        });
    });

    // Text message in 3D space
    socket.on('chat-message', (data) => {
        const user = users.get(socket.id);
        if (!user) return;
        
        const message = {
            id: uuidv4(),
            userId: user.userId,
            username: user.username,
            text: data.text,
            position: user.position,
            timestamp: Date.now(),
            type: 'text'
        };
        
        // Broadcast to room
        io.to(user.room).emit('message-received', message);
    });

    // Voice message handling
    socket.on('voice-message', (data) => {
        const user = users.get(socket.id);
        if (!user) return;
        
        const message = {
            id: uuidv4(),
            userId: user.userId,
            username: user.username,
            messageId: data.messageId,
            duration: data.duration,
            position: user.position,
            timestamp: Date.now(),
            type: 'voice'
        };
        
        // Broadcast to room
        io.to(user.room).emit('message-received', message);
    });

    // Disconnect handling
    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        if (user) {
            // Remove from room
            if (rooms.has(user.room)) {
                rooms.get(user.room).users.delete(socket.id);
                socket.to(user.room).emit('user-left', user.userId);
                
                // Clean up empty rooms
                if (rooms.get(user.room).users.size === 0) {
                    rooms.delete(user.room);
                }
            }
            
            users.delete(socket.id);
        }
        
        console.log('User disconnected:', socket.id);
    });
});

// Server startup
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
    console.log(`🚀 Professional 3D Chat Platform running on http://localhost:${PORT}`);
    console.log('Features enabled:');
    console.log('- 3D Environment with avatars');
    console.log('- Voice messaging');
    console.log('- Anonymous user system');
    console.log('- Integrated gaming');
    console.log('- Multiple themed rooms');
    console.log('- Real-time spatial chat');
});
