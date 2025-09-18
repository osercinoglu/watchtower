// API Base URL
const API_BASE = '/api';

// DOM Elements
const addServerBtn = document.getElementById('addServerBtn');
const addServerModal = document.getElementById('addServerModal');
const addServerForm = document.getElementById('addServerForm');
const refreshAllBtn = document.getElementById('refreshAllBtn');
const serversContainer = document.getElementById('serversContainer');
const loadingIndicator = document.getElementById('loadingIndicator');
const testConnectionBtn = document.getElementById('testConnectionBtn');
const closeModal = document.querySelector('.close');

// State
let servers = [];
let isRefreshing = false;

// Event Listeners
document.addEventListener('DOMContentLoaded', function() {
    loadServers();
    
    addServerBtn.addEventListener('click', openModal);
    closeModal.addEventListener('click', closeModalHandler);
    addServerForm.addEventListener('submit', handleAddServer);
    refreshAllBtn.addEventListener('click', refreshAllServers);
    testConnectionBtn.addEventListener('click', testConnection);
    
    // Close modal when clicking outside
    window.addEventListener('click', function(event) {
        if (event.target === addServerModal) {
            closeModalHandler();
        }
    });
});

// Modal Functions
function openModal() {
    addServerModal.style.display = 'block';
    document.getElementById('serverHost').focus();
}

function closeModalHandler() {
    addServerModal.style.display = 'none';
    addServerForm.reset();
    clearStatus();
}

// Server Management
async function loadServers() {
    try {
        showLoading(true);
        const response = await fetch(`${API_BASE}/servers`);
        const serverIds = await response.json();
        
        if (serverIds.length === 0) {
            showEmptyState();
            return;
        }
        
        await refreshAllServers();
    } catch (error) {
        console.error('Error loading servers:', error);
        showError('Failed to load servers');
    } finally {
        showLoading(false);
    }
}

async function handleAddServer(event) {
    event.preventDefault();
    
    const formData = new FormData(addServerForm);
    const serverData = {
        host: document.getElementById('serverHost').value,
        port: parseInt(document.getElementById('serverPort').value),
        username: document.getElementById('serverUsername').value,
        password: document.getElementById('serverPassword').value || undefined,
        key_path: document.getElementById('serverKeyPath').value || undefined,
        alias: document.getElementById('serverAlias').value || undefined
    };
    
    try {
        const response = await fetch(`${API_BASE}/servers`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(serverData)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            showStatus('Server added successfully!', 'success');
            setTimeout(() => {
                closeModalHandler();
                loadServers();
            }, 1000);
        } else {
            showStatus(result.error || 'Failed to add server', 'error');
        }
    } catch (error) {
        console.error('Error adding server:', error);
        showStatus('Failed to add server', 'error');
    }
}

async function removeServer(serverId) {
    if (!confirm('Are you sure you want to remove this server?')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/servers/${serverId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadServers();
        } else {
            const result = await response.json();
            showError(result.error || 'Failed to remove server');
        }
    } catch (error) {
        console.error('Error removing server:', error);
        showError('Failed to remove server');
    }
}

async function testConnection() {
    const serverData = {
        host: document.getElementById('serverHost').value,
        port: parseInt(document.getElementById('serverPort').value),
        username: document.getElementById('serverUsername').value,
        password: document.getElementById('serverPassword').value || undefined,
        key_path: document.getElementById('serverKeyPath').value || undefined
    };
    
    if (!serverData.host || !serverData.username) {
        showStatus('Please fill in host and username fields', 'error');
        return;
    }
    
    try {
        testConnectionBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Testing...';
        testConnectionBtn.disabled = true;
        
        const response = await fetch(`${API_BASE}/test-connection`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(serverData)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            showStatus('Connection successful!', 'success');
        } else {
            showStatus(result.message || 'Connection failed', 'error');
        }
    } catch (error) {
        console.error('Error testing connection:', error);
        showStatus('Connection test failed', 'error');
    } finally {
        testConnectionBtn.innerHTML = '<i class="fas fa-plug"></i> Test Connection';
        testConnectionBtn.disabled = false;
    }
}

// Metrics Functions
async function refreshAllServers() {
    if (isRefreshing) return;
    
    isRefreshing = true;
    const refreshIcon = refreshAllBtn.querySelector('.fa-sync-alt');
    refreshIcon.classList.add('spinning');
    
    try {
        const response = await fetch(`${API_BASE}/metrics/all`);
        const metricsData = await response.json();
        
        renderServers(metricsData);
    } catch (error) {
        console.error('Error refreshing servers:', error);
        showError('Failed to refresh server metrics');
    } finally {
        isRefreshing = false;
        refreshIcon.classList.remove('spinning');
    }
}

async function refreshServer(serverId) {
    const card = document.querySelector(`[data-server-id="${serverId}"]`);
    const refreshBtn = card.querySelector('.refresh-btn');
    const refreshIcon = refreshBtn.querySelector('.fa-sync-alt');
    
    refreshIcon.classList.add('spinning');
    refreshBtn.disabled = true;
    
    try {
        const response = await fetch(`${API_BASE}/metrics/${serverId}`);
        const metrics = await response.json();
        
        updateServerCard(serverId, metrics);
    } catch (error) {
        console.error('Error refreshing server:', error);
        showError(`Failed to refresh ${serverId}`);
    } finally {
        refreshIcon.classList.remove('spinning');
        refreshBtn.disabled = false;
    }
}

// Rendering Functions
function renderServers(metricsData) {
    serversContainer.innerHTML = '';
    
    if (Object.keys(metricsData).length === 0) {
        showEmptyState();
        return;
    }
    
    Object.entries(metricsData).forEach(([serverId, metrics]) => {
        const serverCard = createServerCard(serverId, metrics);
        serversContainer.appendChild(serverCard);
    });
}

function createServerCard(serverId, metrics) {
    const card = document.createElement('div');
    card.className = `server-card ${metrics.status === 'success' ? 'success' : 'error'}`;
    card.setAttribute('data-server-id', serverId);
    
    const alias = metrics.alias || serverId;
    const timestamp = new Date(metrics.timestamp).toLocaleString();
    
    if (metrics.status === 'error') {
        card.innerHTML = `
            <div class="server-header">
                <div class="server-info">
                    <h3><span class="status-indicator status-offline"></span>${alias}</h3>
                    <p>${serverId}</p>
                </div>
                <div class="server-actions">
                    <button class="btn btn-secondary btn-small refresh-btn" onclick="refreshServer('${serverId}')">
                        <i class="fas fa-sync-alt"></i>
                    </button>
                    <button class="btn btn-danger btn-small" onclick="removeServer('${serverId}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
            <div class="error-message">
                <strong>Connection Error:</strong> ${metrics.error}
            </div>
            <p><small>Last checked: ${timestamp}</small></p>
        `;
    } else {
        card.innerHTML = `
            <div class="server-header">
                <div class="server-info">
                    <h3><span class="status-indicator status-online"></span>${alias}</h3>
                    <p>${serverId}</p>
                </div>
                <div class="server-actions">
                    <button class="btn btn-secondary btn-small refresh-btn" onclick="refreshServer('${serverId}')">
                        <i class="fas fa-sync-alt"></i>
                    </button>
                    <button class="btn btn-danger btn-small" onclick="removeServer('${serverId}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
            <div class="metrics">
                ${createMetricHTML('CPU Usage', metrics.cpu.usage_percent, '%', 'fas fa-microchip')}
                ${createMetricHTML('Memory Usage', metrics.memory.usage_percent, '%', 'fas fa-memory', 
                    `${metrics.memory.used_mb.toFixed(0)} MB / ${metrics.memory.total_mb.toFixed(0)} MB`)}
                ${createMetricHTML('Disk Usage', metrics.disk.usage_percent, '%', 'fas fa-hdd', 
                    `${metrics.disk.used} / ${metrics.disk.total}`)}
            </div>
            <p><small>Last updated: ${timestamp}</small></p>
        `;
    }
    
    return card;
}

function createMetricHTML(name, percentage, unit, icon, additionalInfo = '') {
    const level = getUsageLevel(percentage);
    
    return `
        <div class="metric">
            <div class="metric-header">
                <span class="metric-name">
                    <i class="${icon}"></i> ${name}
                </span>
                <span class="metric-value">${percentage.toFixed(1)}${unit}</span>
            </div>
            <div class="progress-bar">
                <div class="progress-fill ${level}" style="width: ${percentage}%"></div>
            </div>
            ${additionalInfo ? `<small style="color: #666; margin-top: 5px; display: block;">${additionalInfo}</small>` : ''}
        </div>
    `;
}

function updateServerCard(serverId, metrics) {
    const existingCard = document.querySelector(`[data-server-id="${serverId}"]`);
    if (existingCard) {
        const newCard = createServerCard(serverId, metrics);
        existingCard.replaceWith(newCard);
    }
}

function getUsageLevel(percentage) {
    if (percentage < 60) return 'low';
    if (percentage < 80) return 'medium';
    return 'high';
}

// Utility Functions
function showLoading(show) {
    loadingIndicator.classList.toggle('hidden', !show);
}

function showEmptyState() {
    serversContainer.innerHTML = `
        <div style="text-align: center; padding: 60px 20px; color: white; grid-column: 1 / -1;">
            <i class="fas fa-server" style="font-size: 4rem; margin-bottom: 20px; opacity: 0.7;"></i>
            <h2 style="margin-bottom: 10px;">No servers configured</h2>
            <p style="opacity: 0.8;">Click "Add Server" to start monitoring your servers</p>
        </div>
    `;
}

function showError(message) {
    // You could implement a toast notification system here
    console.error(message);
    alert(message); // Simple fallback
}

function showStatus(message, type) {
    const statusDiv = document.getElementById('connectionStatus');
    statusDiv.innerHTML = `<div class="${type === 'success' ? 'success-message' : 'error-message'}">${message}</div>`;
    
    // Clear status after 5 seconds
    setTimeout(() => {
        clearStatus();
    }, 5000);
}

function clearStatus() {
    const statusDiv = document.getElementById('connectionStatus');
    if (statusDiv) {
        statusDiv.innerHTML = '';
    }
}

// Auto-refresh every 30 seconds
setInterval(() => {
    if (!isRefreshing && document.querySelector('.server-card')) {
        refreshAllServers();
    }
}, 30000);