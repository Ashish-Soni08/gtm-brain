use gtm_brain_gpui::app::{DesktopCliArgs, launch_desktop_companion};

fn main() {
    let args = DesktopCliArgs::from_env();
    launch_desktop_companion(args);
}
