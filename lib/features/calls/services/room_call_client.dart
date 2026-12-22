import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
import 'package:permission_handler/permission_handler.dart';

import 'package:livocal/shared/constants/app_config.dart';

enum RoomCallStatus { connecting, waiting, connected, ended, failed }

/// Native host client for the browser guest room (`/ws/room`).
///
/// The browser guest is the WebRTC offerer. This client answers, exchanges ICE
/// candidates over the room socket and plays the remote audio natively.
class RoomCallClient {
  RTCPeerConnection? _pc;
  MediaStream? _local;
  WebSocket? _ws;
  RoomCallStatus _status = RoomCallStatus.connecting;
  final StreamController<RoomCallStatus> _statusController =
      StreamController<RoomCallStatus>.broadcast();
  bool _closed = false;
  bool _muted = false;
  bool _speakerOn = true;
  int _generation = 0;
  final List<RTCIceCandidate> _pendingCandidates = [];
  Future<void> _signalQueue = Future<void>.value();

  Stream<RoomCallStatus> get statusStream => _statusController.stream;
  RoomCallStatus get status => _status;
  bool get isMuted => _muted;
  bool get isSpeakerOn => _speakerOn;

  Future<void> start({required String hostToken}) async {
    final generation = ++_generation;
    _closed = false;
    _signalQueue = Future<void>.value();
    _pendingCandidates.clear();
    _setStatus(RoomCallStatus.connecting);
    bool stale() => _closed || generation != _generation;
    try {
      await _configureVoiceSession();
      if (stale()) return;
      try {
        Helper.setSpeakerphoneOn(true);
      } catch (e) {
        debugPrint('[RoomCallClient] speaker setup failed: $e');
      }

      final mic = await Permission.microphone.request();
      if (!mic.isGranted) {
        throw Exception('microphone_permission_denied');
      }
      if (stale()) return;

      final local = await navigator.mediaDevices.getUserMedia({
        'audio': {
          'echoCancellation': true,
          'noiseSuppression': true,
          'autoGainControl': true,
          'highpassFilter': true,
        },
        'video': false,
      });
      if (stale()) {
        for (final track in local.getTracks()) {
          await track.stop();
        }
        await local.dispose();
        return;
      }
      _local = local;

      final pc = await createPeerConnection(
        await _iceConfiguration(hostToken),
      );
      if (stale()) {
        await pc.close();
        await pc.dispose();
        return;
      }
      _pc = pc;
      for (final track in _local!.getTracks()) {
        await _pc!.addTrack(track, _local!);
        if (stale()) {
          await _cleanup();
          return;
        }
      }

      _pc!.onIceCandidate = (candidate) {
        if (stale()) return;
        _send({
          'type': 'ice',
          'candidate': {
            'candidate': candidate.candidate,
            'sdpMid': candidate.sdpMid,
            'sdpMLineIndex': candidate.sdpMLineIndex,
          },
        });
      };
      _pc!.onTrack = (event) {
        if (!stale() && event.streams.isNotEmpty) {
          _setStatus(RoomCallStatus.connected);
        }
      };
      _pc!.onConnectionState = (state) {
        if (stale()) return;
        if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
          _setStatus(RoomCallStatus.connected);
        } else if (state ==
            RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
          _setStatus(RoomCallStatus.failed);
        }
      };

      await _connectSocket(hostToken, generation);
    } catch (e, st) {
      if (stale()) return;
      debugPrint('[RoomCallClient] start failed: $e\n$st');
      await _cleanup();
      _setStatus(RoomCallStatus.failed);
    }
  }

  Future<void> _configureVoiceSession() async {
    try {
      final session = await AudioSession.instance;
      await session.configure(
        AudioSessionConfiguration(
          avAudioSessionCategory: AVAudioSessionCategory.playAndRecord,
          avAudioSessionCategoryOptions:
              AVAudioSessionCategoryOptions.allowBluetooth |
                  AVAudioSessionCategoryOptions.defaultToSpeaker,
          avAudioSessionMode: AVAudioSessionMode.voiceChat,
          avAudioSessionRouteSharingPolicy:
              AVAudioSessionRouteSharingPolicy.defaultPolicy,
          avAudioSessionSetActiveOptions: AVAudioSessionSetActiveOptions.none,
          androidAudioAttributes: const AndroidAudioAttributes(
            contentType: AndroidAudioContentType.speech,
            flags: AndroidAudioFlags.none,
            usage: AndroidAudioUsage.voiceCommunication,
          ),
          androidAudioFocusGainType: AndroidAudioFocusGainType.gain,
          androidWillPauseWhenDucked: false,
        ),
      );
      await session.setActive(true);
    } catch (e) {
      // Audio-session setup is best-effort; WebRTC owns the actual call audio.
      debugPrint('[RoomCallClient] audio session setup failed: $e');
    }
  }

  Future<Map<String, dynamic>> _iceConfiguration(String hostToken) async {
    try {
      final response = await http
          .get(
            Uri.parse('${AppConfig.relayHttpBaseUrl}/api/public/ice').replace(
              queryParameters: {'token': hostToken},
            ),
          )
          .timeout(const Duration(seconds: 6));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data is Map && data['iceServers'] is List) {
          return {
            'iceServers': data['iceServers'],
            'sdpSemantics': 'unified-plan',
          };
        }
      }
    } catch (e) {
      debugPrint('[RoomCallClient] ICE fetch failed: $e');
    }
    return {
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'},
        {'urls': 'stun:stun1.l.google.com:19302'},
      ],
      'sdpSemantics': 'unified-plan',
    };
  }

  Future<void> _connectSocket(String hostToken, int generation) async {
    final uri = Uri.parse(AppConfig.relayWsBaseUrl).replace(
      path: '/ws/room',
      queryParameters: {'token': hostToken},
    );
    final socket = await WebSocket.connect(uri.toString());
    if (_closed || generation != _generation) {
      await socket.close();
      return;
    }
    _ws = socket;
    _setStatus(RoomCallStatus.waiting);

    socket.listen(
      (data) {
        if (_closed || generation != _generation) return;
        _signalQueue = _signalQueue.then((_) async {
          try {
            if (_closed || generation != _generation) return;
            await _handleMessage(data);
          } catch (e, st) {
            debugPrint('[RoomCallClient] signal handling error: $e\n$st');
          }
        });
      },
      onDone: () {
        if (!_closed && generation == _generation) {
          _setStatus(RoomCallStatus.ended);
        }
      },
      onError: (Object error) {
        debugPrint('[RoomCallClient] socket error: $error');
        if (!_closed && generation == _generation) {
          _setStatus(RoomCallStatus.failed);
        }
      },
    );
  }

  Future<void> _handleMessage(dynamic data) async {
    if (_closed) return;
    final pc = _pc;
    if (pc == null) return;
    late final Map<String, dynamic> message;
    try {
      final decoded = jsonDecode(data.toString());
      if (decoded is! Map) return;
      message = Map<String, dynamic>.from(decoded);
    } catch (_) {
      return;
    }

    switch (message['type']) {
      case 'offer':
        final sdp = message['sdp'];
        if (sdp is! Map) return;
        await pc.setRemoteDescription(
          RTCSessionDescription(
            sdp['sdp']?.toString() ?? '',
            sdp['type']?.toString() ?? 'offer',
          ),
        );
        await _drainPendingCandidates();
        final answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        _send({
          'type': 'answer',
          'sdp': {'type': answer.type, 'sdp': answer.sdp},
        });
        break;
      case 'answer':
        final sdp = message['sdp'];
        if (sdp is! Map) return;
        await pc.setRemoteDescription(
          RTCSessionDescription(
            sdp['sdp']?.toString() ?? '',
            sdp['type']?.toString() ?? 'answer',
          ),
        );
        break;
      case 'ice':
        final candidate = message['candidate'];
        if (candidate is Map) {
          final rtcCandidate = RTCIceCandidate(
            candidate['candidate']?.toString(),
            candidate['sdpMid']?.toString(),
            (candidate['sdpMLineIndex'] as num?)?.toInt(),
          );
          try {
            final remote = await pc.getRemoteDescription();
            if (remote == null) {
              _pendingCandidates.add(rtcCandidate);
            } else {
              await pc.addCandidate(rtcCandidate);
            }
          } catch (e) {
            debugPrint('[RoomCallClient] ICE candidate add failed: $e');
          }
        }
        break;
      case 'peer-joined':
        _setStatus(RoomCallStatus.waiting);
        break;
      case 'peer-left':
        _setStatus(RoomCallStatus.ended);
        break;
      case 'full':
      case 'expired':
        _setStatus(RoomCallStatus.failed);
        break;
      default:
        break;
    }
  }

  void _send(Map<String, dynamic> payload) {
    final socket = _ws;
    if (socket == null || socket.readyState != WebSocket.open) return;
    socket.add(jsonEncode(payload));
  }

  Future<void> _drainPendingCandidates() async {
    final pc = _pc;
    if (pc == null || _pendingCandidates.isEmpty) return;
    final pending = List<RTCIceCandidate>.from(_pendingCandidates);
    _pendingCandidates.clear();
    for (final candidate in pending) {
      try {
        await pc.addCandidate(candidate);
      } catch (e) {
        debugPrint('[RoomCallClient] candidate add failed: $e');
      }
    }
  }

  void setMuted(bool muted) {
    _muted = muted;
    final stream = _local;
    if (stream == null) return;
    for (final track in stream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  void setSpeakerphone(bool enabled) {
    _speakerOn = enabled;
    try {
      Helper.setSpeakerphoneOn(enabled);
    } catch (e) {
      debugPrint('[RoomCallClient] speaker switch failed: $e');
    }
  }

  Future<void> end() async {
    if (_closed) return;
    _closed = true;
    _generation++;
    await _cleanup();
    _setStatus(RoomCallStatus.ended);
  }

  Future<void> _cleanup() async {
    _pendingCandidates.clear();
    try {
      final session = await AudioSession.instance;
      await session.setActive(false);
    } catch (_) {}
    try {
      await _ws?.close();
    } catch (_) {}
    _ws = null;

    final local = _local;
    _local = null;
    if (local != null) {
      for (final track in local.getTracks()) {
        await track.stop();
      }
      await local.dispose();
    }

    final pc = _pc;
    _pc = null;
    if (pc != null) {
      await pc.close();
      await pc.dispose();
    }
  }

  void _setStatus(RoomCallStatus next) {
    if (_status == next || _statusController.isClosed) return;
    _status = next;
    _statusController.add(next);
  }

  Future<void> dispose() async {
    _closed = true;
    _generation++;
    await _cleanup();
    await _statusController.close();
  }
}
