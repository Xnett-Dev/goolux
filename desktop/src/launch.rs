// Launch Services can leave AppKit waiting for its initial open event.
// Tauri has not entered setup yet, so its own main-thread callbacks are
// also waiting. Use the native main queue to retry once in this process.
use objc2_foundation::{NSAppleEventDescriptor as Event, NSAppleEventSendOptions};
use std::sync::atomic::{AtomicBool, Ordering};

static SETUP: AtomicBool = AtomicBool::new(false);

pub fn ready() {
    SETUP.store(true, Ordering::Release);
}

fn pending() -> bool {
    !SETUP.load(Ordering::Acquire) && !super::WINDOW_CONNECTED.load(Ordering::Acquire)
}

pub fn watch() {
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(3));
        if pending() {
            dispatch2::DispatchQueue::main().exec_async(|| {
                // Setup may have run while this callback was queued.
                if !pending() {
                    return;
                }
                let target = Event::currentProcessDescriptor();
                let open = Event::appleEventWithEventClass_eventID_targetDescriptor_returnID_transactionID(
                    u32::from_be_bytes(*b"aevt"),
                    u32::from_be_bytes(*b"oapp"),
                    Some(&target),
                    -1,
                    0,
                );
                eprintln!("Retrying initial application open.");
                let _ = open.sendEventWithOptions_timeout_error(NSAppleEventSendOptions::NoReply, 1.0);
            });
        }
    });
}
