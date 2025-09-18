from flask import Flask, request, jsonify, render_template, send_from_directory
from flask_cors import CORS
import paramiko
import json
import time
import threading
from datetime import datetime
import os

app = Flask(__name__, 
           template_folder='../frontend/templates',
           static_folder='../frontend/static')
CORS(app)

# In-memory storage for servers and their metrics
servers = {}
server_metrics = {}

class SSHMonitor:
    def __init__(self, host, port, username, password=None, key_path=None):
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.key_path = key_path
        
    def connect(self):
        """Establish SSH connection"""
        try:
            ssh = paramiko.SSHClient()
            ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            
            if self.key_path:
                ssh.connect(self.host, port=self.port, username=self.username, key_filename=self.key_path)
            else:
                ssh.connect(self.host, port=self.port, username=self.username, password=self.password)
            
            return ssh
        except Exception as e:
            raise Exception(f"SSH connection failed: {str(e)}")
    
    def get_cpu_usage(self, ssh):
        """Get CPU usage percentage"""
        try:
            # Get CPU usage using top command
            stdin, stdout, stderr = ssh.exec_command("top -bn1 | grep 'Cpu(s)' | awk '{print $2}' | awk -F'%' '{print $1}'")
            cpu_usage = stdout.read().decode().strip()
            if cpu_usage:
                return float(cpu_usage.replace('us,', ''))
            
            # Fallback method using /proc/stat
            stdin, stdout, stderr = ssh.exec_command("grep 'cpu ' /proc/stat | awk '{usage=($2+$4)*100/($2+$3+$4+$5)} END {print usage}'")
            cpu_usage = stdout.read().decode().strip()
            return float(cpu_usage) if cpu_usage else 0.0
        except:
            return 0.0
    
    def get_memory_usage(self, ssh):
        """Get memory usage information"""
        try:
            stdin, stdout, stderr = ssh.exec_command("free -m | awk 'NR==2{printf \"%.2f %.2f %.2f\", $3*100/$2, $2, $3}'")
            memory_info = stdout.read().decode().strip().split()
            if len(memory_info) >= 3:
                return {
                    'usage_percent': float(memory_info[0]),
                    'total_mb': float(memory_info[1]),
                    'used_mb': float(memory_info[2])
                }
        except:
            pass
        return {'usage_percent': 0.0, 'total_mb': 0.0, 'used_mb': 0.0}
    
    def get_disk_usage(self, ssh):
        """Get disk usage information"""
        try:
            stdin, stdout, stderr = ssh.exec_command("df -h --total | grep 'total' | awk '{print $5, $2, $3}' | tr -d '%'")
            disk_info = stdout.read().decode().strip().split()
            if len(disk_info) >= 3:
                return {
                    'usage_percent': float(disk_info[0]),
                    'total': disk_info[1],
                    'used': disk_info[2]
                }
        except:
            pass
        return {'usage_percent': 0.0, 'total': '0G', 'used': '0G'}
    
    def get_cpu_info(self, ssh):
        """Get CPU information"""
        try:
            stdin, stdout, stderr = ssh.exec_command("nproc")
            cpu_cores = stdout.read().decode().strip()
            
            stdin, stdout, stderr = ssh.exec_command("grep 'model name' /proc/cpuinfo | head -1 | cut -d':' -f2")
            cpu_model = stdout.read().decode().strip()
            
            return {
                'cores': int(cpu_cores) if cpu_cores else 1,
                'model': cpu_model if cpu_model else 'Unknown'
            }
        except:
            return {'cores': 1, 'model': 'Unknown'}
    
    def get_all_metrics(self):
        """Get all system metrics"""
        try:
            ssh = self.connect()
            
            cpu_usage = self.get_cpu_usage(ssh)
            memory_info = self.get_memory_usage(ssh)
            disk_info = self.get_disk_usage(ssh)
            cpu_info = self.get_cpu_info(ssh)
            
            ssh.close()
            
            return {
                'status': 'success',
                'timestamp': datetime.now().isoformat(),
                'cpu': {
                    'usage_percent': cpu_usage,
                    'cores': cpu_info['cores'],
                    'model': cpu_info['model']
                },
                'memory': memory_info,
                'disk': disk_info,
                'host': self.host,
                'port': self.port
            }
        except Exception as e:
            return {
                'status': 'error',
                'error': str(e),
                'timestamp': datetime.now().isoformat(),
                'host': self.host,
                'port': self.port
            }

@app.route('/')
def index():
    """Serve the main page"""
    return render_template('index.html')

@app.route('/api/servers', methods=['GET'])
def get_servers():
    """Get list of configured servers"""
    return jsonify(list(servers.keys()))

@app.route('/api/servers', methods=['POST'])
def add_server():
    """Add a new server to monitor"""
    data = request.json
    
    required_fields = ['host', 'port', 'username']
    if not all(field in data for field in required_fields):
        return jsonify({'error': 'Missing required fields: host, port, username'}), 400
    
    server_id = f"{data['host']}:{data['port']}"
    servers[server_id] = {
        'host': data['host'],
        'port': int(data['port']),
        'username': data['username'],
        'password': data.get('password'),
        'key_path': data.get('key_path'),
        'alias': data.get('alias', server_id)
    }
    
    return jsonify({'message': f'Server {server_id} added successfully', 'server_id': server_id})

@app.route('/api/servers/<server_id>', methods=['DELETE'])
def remove_server(server_id):
    """Remove a server from monitoring"""
    if server_id in servers:
        del servers[server_id]
        if server_id in server_metrics:
            del server_metrics[server_id]
        return jsonify({'message': f'Server {server_id} removed successfully'})
    return jsonify({'error': 'Server not found'}), 404

@app.route('/api/metrics/<server_id>', methods=['GET'])
def get_metrics(server_id):
    """Get metrics for a specific server"""
    if server_id not in servers:
        return jsonify({'error': 'Server not found'}), 404
    
    server_config = servers[server_id]
    monitor = SSHMonitor(
        server_config['host'],
        server_config['port'],
        server_config['username'],
        server_config.get('password'),
        server_config.get('key_path')
    )
    
    metrics = monitor.get_all_metrics()
    server_metrics[server_id] = metrics
    
    return jsonify(metrics)

@app.route('/api/metrics/all', methods=['GET'])
def get_all_metrics():
    """Get metrics for all configured servers"""
    results = {}
    
    for server_id, server_config in servers.items():
        monitor = SSHMonitor(
            server_config['host'],
            server_config['port'],
            server_config['username'],
            server_config.get('password'),
            server_config.get('key_path')
        )
        
        metrics = monitor.get_all_metrics()
        metrics['alias'] = server_config.get('alias', server_id)
        results[server_id] = metrics
        server_metrics[server_id] = metrics
    
    return jsonify(results)

@app.route('/api/test-connection', methods=['POST'])
def test_connection():
    """Test SSH connection to a server"""
    data = request.json
    
    try:
        monitor = SSHMonitor(
            data['host'],
            int(data['port']),
            data['username'],
            data.get('password'),
            data.get('key_path')
        )
        
        ssh = monitor.connect()
        ssh.close()
        
        return jsonify({'status': 'success', 'message': 'Connection successful'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 400

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)