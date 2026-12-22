import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:livocal/features/chat/models/attachement.dart';

enum MessageStatus {
  pending('PENDING'),
  sent('SENT'),
  delivered('DELIVERED'),
  seen('SEEN');

  const MessageStatus(this.value);
  final String value;

  factory MessageStatus.fromValue(String value) {
    final res = MessageStatus.values.where(
      (element) => element.value == value,
    );

    if (res.isEmpty) {
      throw 'ValueError: $value is not a valid status code';
    }

    return res.first;
  }

  static MessageStatus tryFromValue(Object? value) {
    final text = value?.toString() ?? '';
    for (final item in MessageStatus.values) {
      if (item.value == text) return item;
    }
    return MessageStatus.sent;
  }
}

String _safeText(Object? value, [String fallback = '']) {
  if (value == null) return fallback;
  if (value is String) return value;
  if (value is num || value is bool) return value.toString();
  return fallback;
}

Timestamp _safeTimestamp(Object? value) {
  if (value is Timestamp) return value;
  if (value is Map) {
    final seconds = value['_seconds'] ?? value['seconds'];
    final nanos = value['_nanoseconds'] ?? value['nanoseconds'] ?? 0;
    if (seconds is num) {
      return Timestamp(seconds.toInt(), nanos is num ? nanos.toInt() : 0);
    }
  }
  if (value is int) return Timestamp.fromMillisecondsSinceEpoch(value);
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return Timestamp.fromDate(parsed);
  }
  return Timestamp.now();
}

Timestamp? _safeExpiresAt(Object? value) {
  if (value == null) return null;
  if (value is Timestamp) return value;
  if (value is Map) {
    final seconds = value['_seconds'] ?? value['seconds'];
    final nanos = value['_nanoseconds'] ?? value['nanoseconds'] ?? 0;
    if (seconds is num) {
      return Timestamp(seconds.toInt(), nanos is num ? nanos.toInt() : 0);
    }
  }
  if (value is int) return Timestamp.fromMillisecondsSinceEpoch(value);
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return Timestamp.fromDate(parsed);
  }
  return null;
}

class ReplyToMessage {
  final String messageId;
  final String senderId;
  final String senderName;
  final String snippet;
  final String? attachmentType;

  const ReplyToMessage({
    required this.messageId,
    required this.senderId,
    required this.senderName,
    required this.snippet,
    this.attachmentType,
  });

  factory ReplyToMessage.fromMap(Map<String, dynamic> map) {
    return ReplyToMessage(
      messageId: map['messageId'] as String? ?? '',
      senderId: map['senderId'] as String? ?? '',
      senderName: map['senderName'] as String? ?? '',
      snippet: map['snippet'] as String? ?? '',
      attachmentType: map['attachmentType'] as String?,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'messageId': messageId,
      'senderId': senderId,
      'senderName': senderName,
      'snippet': snippet,
      if (attachmentType != null) 'attachmentType': attachmentType,
    };
  }
}

class Message {
  final String id;
  final String content;
  final String senderId;
  final String receiverId;
  final Timestamp timestamp;
  final Attachment? attachment;
  MessageStatus status;
  final bool isDeleted;
  final Timestamp? expiresAt;
  final String? disappearingDuration;
  final ReplyToMessage? replyTo;

  /// Links a message to a freelancer invoice (Firestore only, not stored in
  /// the local Isar mirror). Used to open/verify an invoice from a chat bubble.
  final String? invoiceId;

  Message({
    required this.id,
    required this.content,
    required this.senderId,
    required this.receiverId,
    required this.timestamp,
    required this.status,
    this.attachment,
    this.isDeleted = false,
    this.expiresAt,
    this.disappearingDuration,
    this.replyTo,
    this.invoiceId,
  });

  factory Message.fromMap(Map<String, dynamic> msgData) {
    final rawContent = _safeText(msgData['content']);
    final isDeletedMsg = msgData['deletedForEveryone'] == true ||
        msgData['isDeleted'] == true ||
        rawContent == '🚫 This message was deleted';

    ReplyToMessage? parsedReplyTo;
    final rawReply = msgData['replyTo'];
    if (rawReply is Map) {
      try {
        parsedReplyTo = ReplyToMessage.fromMap(
          Map<String, dynamic>.from(rawReply),
        );
      } catch (_) {
        parsedReplyTo = null;
      }
    }

    Attachment? attachment;
    final rawAttachment = msgData['attachment'];
    if (rawAttachment is Map) {
      try {
        attachment = Attachment.fromMap(
          Map<String, dynamic>.from(rawAttachment),
        );
      } catch (_) {
        attachment = null;
      }
    }

    final rawInvoice = msgData['invoiceId'];
    return Message(
      id: _safeText(msgData['id'] ?? msgData['messageId']),
      content: rawContent,
      status: MessageStatus.tryFromValue(msgData['status']),
      senderId: _safeText(msgData['senderId']),
      receiverId: _safeText(msgData['receiverId']),
      timestamp: _safeTimestamp(msgData['timestamp']),
      attachment: attachment,
      isDeleted: isDeletedMsg,
      expiresAt: _safeExpiresAt(msgData['expiresAt']),
      disappearingDuration: msgData['disappearingDuration'] is String
          ? msgData['disappearingDuration'] as String
          : null,
      replyTo: parsedReplyTo,
      invoiceId: rawInvoice == null ? null : _safeText(rawInvoice),
    );
  }

  Message copyWith({
    String? id,
    String? content,
    String? senderId,
    String? receiverId,
    Timestamp? timestamp,
    MessageStatus? status,
    Attachment? attachment,
    bool? isDeleted,
    Timestamp? expiresAt,
    String? disappearingDuration,
    ReplyToMessage? replyTo,
    String? invoiceId,
  }) {
    return Message(
      id: id ?? this.id,
      content: content ?? this.content,
      senderId: senderId ?? this.senderId,
      receiverId: receiverId ?? this.receiverId,
      timestamp: timestamp ?? this.timestamp,
      status: status ?? this.status,
      attachment: attachment ?? this.attachment,
      isDeleted: isDeleted ?? this.isDeleted,
      expiresAt: expiresAt ?? this.expiresAt,
      disappearingDuration: disappearingDuration ?? this.disappearingDuration,
      replyTo: replyTo ?? this.replyTo,
      invoiceId: invoiceId ?? this.invoiceId,
    );
  }

  @override
  String toString() {
    return content;
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'content': content,
      'status': status.value,
      'senderId': senderId,
      'receiverId': receiverId,
      'timestamp': timestamp,
      if (expiresAt != null) 'expiresAt': expiresAt,
      if (disappearingDuration != null) 'disappearingDuration': disappearingDuration,
      if (replyTo != null) 'replyTo': replyTo!.toMap(),
      if (invoiceId != null) 'invoiceId': invoiceId,
      "attachment": attachment?.toMap(),
      'isDeleted': isDeleted,
      'deletedForEveryone': isDeleted,
    };
  }
}

enum MessageAction {
  statusUpdate('STATUS_UPDATE');

  const MessageAction(this.value);
  final String value;

  factory MessageAction.fromValue(String value) {
    final res = MessageAction.values.where(
      (element) => element.value == value,
    );

    if (res.isEmpty) {
      throw 'ValueError: $value is not a valid action';
    }

    return res.first;
  }
}

class SystemMessage {
  final String targetId;
  final MessageAction action;
  final String update;
  final String? senderId;

  SystemMessage({
    required this.targetId,
    required this.action,
    required this.update,
    this.senderId,
  });

  factory SystemMessage.fromMap(Map<String, dynamic> msgData) {
    final targetId = _safeText(msgData['targetId']);
    final actionText = _safeText(msgData['action']);
    MessageAction? action;
    for (final candidate in MessageAction.values) {
      if (candidate.value == actionText) {
        action = candidate;
        break;
      }
    }
    if (targetId.isEmpty || action == null) {
      throw const FormatException('Malformed system message');
    }
    return SystemMessage(
      targetId: targetId,
      action: action,
      update: _safeText(msgData['update']),
      senderId:
          msgData['senderId'] == null ? null : _safeText(msgData['senderId']),
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'targetId': targetId,
      'action': action.value,
      'update': update,
      if (senderId != null) 'senderId': senderId,
    };
  }
}
