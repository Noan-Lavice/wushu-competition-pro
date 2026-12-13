; Wushu Competition Pro : installateur Windows (Inno Setup 6, en français).
; Compilé par construire-paquet.ps1 :
;   ISCC.exe /DAppVersion=0.7.0 /DSourceDir=<paquet> /DOutputDir=<sortie> installateur.iss
;
; Programme : C:\Program Files\Wushu Competition Pro (Node.js, PostgreSQL, serveur, interface).
; Données   : C:\ProgramData\Wushu Competition Pro (base, sauvegardes, certificats, journaux,
;             configuration), conservées à la désinstallation.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\dist\windows\paquet"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\dist\windows"
#endif
#define AppName "Wushu Competition Pro"
#define PowerShell "{sys}\WindowsPowerShell\v1.0\powershell.exe"
#define PsArgs "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File"
#define DataDir "{commonappdata}\Wushu Competition Pro"

[Setup]
AppId={{8E3C6F1A-5B2D-4C7E-9A41-2F6D8B0C9E17}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppName}
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir={#OutputDir}
OutputBaseFilename=WushuCompetitionPro-{#AppVersion}-installation
SetupIconFile=ressources\wcp.ico
UninstallDisplayIcon={app}\ressources\wcp.ico
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupLogging=yes
CloseApplications=no
ShowLanguageDialog=no

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"

[Tasks]
Name: "desktopicon"; Description: "Créer les raccourcis Démarrer / Arrêter sur le Bureau"; GroupDescription: "Raccourcis :"
Name: "autostart"; Description: "Démarrer le serveur à chaque ouverture de session Windows"; GroupDescription: "Démarrage :"; Flags: unchecked
Name: "firewallpublic"; Description: "Autoriser aussi les réseaux classés « Public » (déconseillé : préférez classer le Wi-Fi de la compétition en « Privé »)"; GroupDescription: "Pare-feu Windows :"; Flags: unchecked

[Dirs]
; Dossier des données : modifiable par les utilisateurs du PC (le serveur tourne dans leur session).
Name: "{#DataDir}"; Permissions: users-modify; Flags: uninsneveruninstall
Name: "{#DataDir}\sauvegardes"; Flags: uninsneveruninstall
Name: "{#DataDir}\journaux"; Flags: uninsneveruninstall

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Démarrer Wushu Competition Pro"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\demarrer.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\ressources\wcp.ico"; Comment: "Démarre le serveur et ouvre l'interface"
Name: "{group}\Arrêter le serveur"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\arreter.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\ressources\arreter.ico"
Name: "{group}\État du serveur et adresses"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\etat.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\ressources\etat.ico"
Name: "{group}\Guide d'utilisation"; Filename: "{app}\docs\index.html"
Name: "{group}\Dossier des sauvegardes"; Filename: "{#DataDir}\sauvegardes"
Name: "{group}\Journaux"; Filename: "{#DataDir}\journaux"
Name: "{group}\Désinstaller Wushu Competition Pro"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Démarrer Wushu Competition Pro"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\demarrer.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\ressources\wcp.ico"; Tasks: desktopicon
Name: "{autodesktop}\Arrêter Wushu Competition Pro"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\arreter.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\ressources\arreter.ico"; Tasks: desktopicon
Name: "{commonstartup}\Wushu Competition Pro (serveur)"; Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\demarrer.ps1"" -Silencieux -SansNavigateur"; WorkingDir: "{app}"; IconFilename: "{app}\ressources\wcp.ico"; Tasks: autostart

[Run]
Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\demarrer.ps1"""; Description: "Démarrer le serveur et ouvrir l'interface"; Flags: postinstall nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{#PowerShell}"; Parameters: "{#PsArgs} ""{app}\scripts\desinstaller.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "ArretEtPareFeu"

[Code]
var
  AdminPassword: String;
  InitError: Boolean;
  PasswordPage: TOutputMsgMemoWizardPage;

function PowerShellExe(): String;
begin
  Result := ExpandConstant('{#PowerShell}');
end;

procedure InitializeWizard();
begin
  PasswordPage := CreateOutputMsgMemoPage(wpInfoAfter,
    'Premier accès', 'Notez le mot de passe du compte administrateur.',
    'Ouvrez l''interface (raccourci « Démarrer Wushu Competition Pro ») et connectez-vous avec ce compte. ' +
    'Un nouveau mot de passe vous sera demandé à la première connexion.', '');
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = PasswordPage.ID) and (AdminPassword = '') and (not InitError);
end;

// Mise à jour : le serveur en cours est arrêté avant de remplacer les fichiers.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Script: String;
  ResultCode: Integer;
begin
  Result := '';
  Script := ExpandConstant('{app}\scripts\arreter.ps1');
  if FileExists(Script) then
  begin
    Log('Arrêt du serveur déjà installé');
    Exec(PowerShellExe(), '{#PsArgs} "' + Script + '" -Silencieux', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Log('Code de sortie : ' + IntToStr(ResultCode));
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Params, PasswordFile, LogFile: String;
  ResultCode: Integer;
  Content: AnsiString;
begin
  if CurStep <> ssPostInstall then Exit;
  PasswordFile := ExpandConstant('{tmp}\wcp-admin.txt');
  LogFile := ExpandConstant('{#DataDir}\journaux\lanceur.log');
  Params := '{#PsArgs} "' + ExpandConstant('{app}\scripts\initialiser.ps1') + '" -Silencieux -FichierMotDePasse "' + PasswordFile + '"';
  if WizardIsTaskSelected('firewallpublic') then Params := Params + ' -ParefeuPublic';
  WizardForm.StatusLabel.Caption := 'Préparation de la base de données (une à deux minutes)…';
  Log('Initialisation : ' + Params);
  if not Exec(PowerShellExe(), Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    ResultCode := -1;
  Log('Initialisation, code de sortie : ' + IntToStr(ResultCode));
  if FileExists(PasswordFile) and LoadStringFromFile(PasswordFile, Content) then
  begin
    AdminPassword := Trim(String(Content));
    DeleteFile(PasswordFile);
  end;
  InitError := ResultCode <> 0;
  if InitError then
  begin
    PasswordPage.RichEditViewer.Lines.Text :=
      'La préparation de la base de données a échoué (code ' + IntToStr(ResultCode) + ').' + #13#10 + #13#10 +
      'Consultez les journaux : ' + ExpandConstant('{#DataDir}\journaux') + #13#10 +
      '(lanceur.log, installation.log, postgresql.log), puis relancez l''installation.';
    SuppressibleMsgBox('La préparation de la base de données a échoué. Voir ' + LogFile, mbError, MB_OK, IDOK);
  end
  else if AdminPassword <> '' then
    PasswordPage.RichEditViewer.Lines.Text :=
      'Identifiant : admin' + #13#10 +
      'Mot de passe : ' + AdminPassword + #13#10 + #13#10 +
      'Adresse sur ce PC : http://localhost:4000' + #13#10 + #13#10 +
      'Une copie est enregistrée dans ' + ExpandConstant('{#DataDir}\config\premier-mot-de-passe-admin.txt') +
      ' (lisible par un administrateur du PC).';
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and (not UninstallSilent) then
    MsgBox('Les données (base, sauvegardes, certificats, configuration) sont conservées dans :' + #13#10 +
      ExpandConstant('{#DataDir}') + #13#10 + #13#10 +
      'Une nouvelle installation les reprendra. Supprimez ce dossier vous-même pour tout effacer ' +
      '(pensez à copier vos sauvegardes avant).', mbInformation, MB_OK);
end;
