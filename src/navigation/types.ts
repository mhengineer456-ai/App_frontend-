import { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  Login: undefined;
  Register: undefined;
};

export type GateTabsParamList = {
  GateHomeTab: undefined;
  GateScanTab: undefined;
  OrdersTab: undefined;
  ComplaintsTab: undefined;
  AlertsTab?: undefined;
  ProfileTab: undefined;
};

export type SupervisorTabsParamList = {
  SupervisorHomeTab: undefined;
  SupervisorScanTab: undefined;
  OrdersTab: undefined;
  ComplaintsTab: undefined;
  AlertsTab?: undefined;
  ProfileTab: undefined;
};

export type StoreTabsParamList = {
  StoreHomeTab: undefined;
  StoreScanTab: undefined;
  OrdersTab: undefined;
  ComplaintsTab: undefined;
  AlertsTab?: undefined;
  ProfileTab: undefined;
};

export type UserTabsParamList = {
  HomeTab: undefined;
  ScanTab: undefined;
  OrdersTab: undefined;
  ComplaintsTab?: undefined;
  AlertsTab?: undefined;
  ProfileTab: undefined;
};

export type AdminTabsParamList = {
  DashboardTab: undefined;
  ScansTab: undefined;
  OrdersTab: undefined;
  ComplaintsTab: undefined;
  UsersTab: undefined;
  AlertsTab?: undefined;
  ProfileTab: undefined;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  GateRoot: NavigatorScreenParams<GateTabsParamList>;
  StoreRoot: NavigatorScreenParams<StoreTabsParamList>;
  SupervisorRoot: NavigatorScreenParams<SupervisorTabsParamList>;
  UserRoot: NavigatorScreenParams<UserTabsParamList>;
  AdminRoot: NavigatorScreenParams<AdminTabsParamList>;
  Scanner: undefined;
  ConfirmScan: { lotNumber: string; prefetchedLookup?: any };
  LotDetail: { lotNumber: string };
  WorkflowTracker?: { poOrRgp?: string; fromAlarm?: boolean };
  NotificationSettings: undefined;
  Alerts: undefined;
};
