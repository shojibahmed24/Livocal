import 'package:flutter/material.dart';

import 'package:livocal/features/freelancer/models/crm_entry.dart';
import 'package:livocal/features/freelancer/models/invoice.dart';
import 'package:livocal/features/freelancer/views/client_details_sheet.dart';
import 'package:livocal/features/freelancer/views/invoice_editor_screen.dart';
import 'package:livocal/features/freelancer/views/invoices_screen.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/navigator_key.dart';

/// Maps local notification payloads to the right screen. Kept out of
/// ReminderService so the notification layer does not import UI screens.
class ReminderRouter {
  ReminderRouter._();

  static Future<void> handle(String payload) async {
    final nav = appNavigatorKey.currentState;
    final context = appNavigatorKey.currentContext;
    if (nav == null || context == null) return;
    final parts = payload.split(':');
    if (parts.length < 2) return;

    switch (parts[0]) {
      case 'invoice':
        final id = int.tryParse(parts[1]);
        if (id == null) return;
        final invoice = await IsarDb.isar.invoices.get(id);
        final user = getCurrentUser();
        if (invoice == null || user == null) return;
        await nav.push(
          MaterialPageRoute(
            builder: (_) => InvoiceEditorScreen(
              user: user,
              clientUid: invoice.clientUid,
              clientName: invoice.clientName,
              invoice: invoice,
            ),
          ),
        );
        return;

      case 'followup':
        final id = int.tryParse(parts[1]);
        if (id == null) return;
        final entry = await IsarDb.isar.crmEntrys.get(id);
        final user = getCurrentUser();
        if (entry == null || user == null) return;
        final peer = await IsarDb.getUserById(entry.peerUid);
        if (!context.mounted) return;
        await showModalBottomSheet<void>(
          context: context,
          isScrollControlled: true,
          builder: (_) => ClientDetailsSheet(
            ownerUid: user.id,
            peerUid: entry.peerUid,
            peerName: peer?.name ?? entry.peerUid,
          ),
        );
        return;

      case 'digest':
        final user = getCurrentUser();
        if (user == null) return;
        await nav.push(
          MaterialPageRoute(
            builder: (_) => InvoicesScreen(user: user),
          ),
        );
        return;
    }
  }
}
