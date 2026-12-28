# Built by packaging/build-rpm.sh from files it has already compiled; nothing is fetched here.
%bcond desktop 1
%global debug_package %{nil}
%global __brp_mangle_shebangs %{nil}
%global __brp_python_bytecompile %{nil}
%global _build_id_links none
# The bundled Python packages are this package's own: they neither satisfy nor need anything on the system.
%global __provides_exclude_from ^%{_libdir}/goolux/.*$
%global __requires_exclude_from ^%{_libdir}/goolux/.*$

Name:           goolux
Version:        %{xn_version}
Release:        %{xn_release}%{?dist}
Summary:        Local-first AI harness: command line and local server
License:        %{xn_license}
Requires:       python(abi) = %{xn_python}
Requires:       bubblewrap
Recommends:     ripgrep
Recommends:     git-core
# Pre-release builds include 0.1.0~dev0, which sorts *after* 0.1.0~a5~dev0.
Obsoletes:      xnloom < 0.1.0
Provides:       xnloom = %{version}-%{release}
Provides:       xnloom%{?_isa} = %{version}-%{release}

%description
goolux, by Xnett. Chat, build and automate with your own models, skills and tools.

%if %{with desktop}
%package desktop
Summary:        goolux desktop, the window of the local-first AI harness
Requires:       %{name}%{?_isa} = %{version}-%{release}
Requires:       webkit2gtk4.1
Obsoletes:      xnloom-desktop < 0.1.0
Provides:       xnloom-desktop = %{version}-%{release}
Provides:       xnloom-desktop%{?_isa} = %{version}-%{release}

%description desktop
goolux desktop: the window of goolux, by Xnett.
%endif

%install
cp -a %{xn_stage}/. %{buildroot}/

%files
%{_bindir}/goolux
%{_bindir}/goolux-tui
%{_bindir}/xnloom
%{_bindir}/xnloom-tui
%{_libdir}/goolux
%license %{_datadir}/licenses/goolux

%if %{with desktop}
%files desktop
%{_bindir}/goolux-desktop
%{_bindir}/xnloom-desktop
%{_datadir}/applications/goolux.desktop
%{_datadir}/icons/hicolor/*/apps/goolux.*
%endif
